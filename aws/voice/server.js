// HTTP health check and the WebSocket door: who may call, how many at once, and how much they may send.
import { createServer } from 'node:http';
import { WebSocketServer } from 'ws';
import { Call } from './call.js';
import { verify } from './ticket.js';
import { problem } from './words.js';

// spend(claim) -> false if this ticket was used before. log(object) must never be given ids, names, words or urls.
export function voiceServer({ secret, origins, read, change, spend, openStream, maxCalls = 10, perHour = 20, limits, log = () => {} }) {
  const live = new Map(), recent = new Map(); let draining = false, taken = 0;
  const server = createServer((req, res) => { const ok = req.method === 'GET' && req.url === '/voice/health'; res.writeHead(ok ? draining ? 503 : 200 : 404, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(ok ? { ok: !draining } : { error: 'Not found.' })); });
  server.headersTimeout = 10000; server.requestTimeout = 10000;
  const wss = new WebSocketServer({ noServer: true, maxPayload: 16384, perMessageDeflate: false });

  server.on('upgrade', (req, socket, head) => {
    const [path, query] = req.url.split('?'), refuse = status => { socket.on('error', () => {}); socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`); };
    if (path !== '/voice') return refuse('404 Not Found');
    if (!origins.includes(req.headers.origin)) { log({ event: 'refused', why: 'origin' }); return refuse('403 Forbidden'); }
    if (wss.clients.size >= maxCalls * 3) return refuse('503 Service Unavailable');
    wss.handleUpgrade(req, socket, head, ws => answer(ws, new URLSearchParams(query)));
  });

  const often = guest => { const t = Date.now(); for (const [k, v] of recent) if (v.at(-1) < t - 3600000) recent.delete(k); const list = (recent.get(guest) || []).filter(x => x > t - 3600000); if (list.length >= perHour) return true; recent.set(guest, [...list, t]); return false; };

  async function answer(ws, query) {
    const asked = query.get('lang'), began = Date.now(); let lang = asked === 'hi' ? 'hi' : 'en', call = null, key, held = false;
    const send = o => { if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(o)); };
    const hang = () => { ws.close(1000); setTimeout(() => ws.terminate(), 2000).unref(); };
    const free = () => { if (held) { held = false; taken--; } };
    const refuse = why => { log({ event: 'refused', why }); send({ type: 'error', message: problem(why, lang) }); send({ type: 'end', reason: 'error' }); free(); hang(); };
    // Enough for live audio and for the burst after a short network gap. More audio is dropped; a flood ends the call.
    let bytes = 131072, frames = 600, at = Date.now();
    ws.on('error', () => {});
    ws.on('close', () => { call?.end('left'); free(); });
    ws.on('message', (data, binary) => {
      const t = Date.now(); bytes = Math.min(131072, bytes + (t - at) * 48); frames = Math.min(600, frames + (t - at) * 0.15); at = t;
      if (--frames < 0) { if (call && !call.over) { send({ type: 'error', message: problem('flood', lang) }); call.end('error'); } else ws.terminate(); return; }
      if (binary) { if (bytes >= data.length) { bytes -= data.length; call?.audio(data); } return; }
      let m; try { m = JSON.parse(data); } catch { return; } if (m?.type === 'stop') { if (call) call.end('guest'); else hang(); }
    });

    if (draining || taken >= maxCalls) return refuse('busy');
    held = true; taken++;
    try {
      const claim = verify(query.get('ticket'), secret); if (!claim || !await spend(claim)) return refuse('ticket');
      key = claim.weddingId + '.' + claim.guestId; if (often(key)) return refuse('often');
      const home = await read(claim.weddingId, book => { book.guest(claim.guestId); return book.meta.lang; }); if (asked !== 'hi' && asked !== 'en') lang = home;
      if (ws.readyState !== ws.OPEN) return free(); if (draining) return refuse('busy');
      live.get(key)?.end('replaced'); // the same household called again, perhaps after a reload
      call = new Call({ weddingId: claim.weddingId, guestId: claim.guestId, purpose: claim.purpose, lang, read, change, openStream, limits, send, play: b => { if (ws.readyState === ws.OPEN) ws.send(b, { binary: true }); }, waiting: () => ws.bufferedAmount,
        ended: ({ reason, error }) => { if (live.get(key) === call) live.delete(key); free(); hang(); log({ event: 'call', reason, error, seconds: Math.round((Date.now() - began) / 1000) }); } });
      live.set(key, call); call.start();
    } catch (e) { log({ event: 'fault', error: e?.name }); refuse(e?.status === 404 ? 'gone' : 'model'); }
  }

  // Take no new calls, let people finish for a while, then end the rest politely.
  async function stop(wait = 20000) {
    if (draining) return; draining = true; const until = Date.now() + wait;
    while (taken && Date.now() < until) await new Promise(r => setTimeout(r, Math.min(200, wait)));
    for (const call of [...live.values()]) call.end('restart');
    await new Promise(r => setTimeout(r, 100)); for (const ws of wss.clients) ws.terminate();
    await new Promise(r => { server.close(r); server.closeAllConnections(); });
  }
  return { server, stop };
}
