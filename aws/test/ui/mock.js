// A stand-in for the AWS version, for testing the pages. No cloud, nothing saved. Run: node aws/test/ui/mock.js [port]
// Follows aws/DESIGN.md. POST /test changes how it behaves; GET /test shows what the voice server heard.
import http from 'node:http'; import { readFile } from 'node:fs/promises'; import { extname } from 'node:path'; import { WebSocketServer } from 'ws';
import { Book, Problem, newId, hash } from '../../../src/wedding.js';
const PORT = +process.argv[2] || 4341, WEB = new URL('../../../web/', import.meta.url), TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const CSP = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; media-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";
const HEAD = { 'content-security-policy': CSP, 'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff', 'permissions-policy': 'camera=(), microphone=(self), geolocation=()' };
const books = new Map(), runs = new Map(), tickets = new Map(), mode = { aws: true, voice: true, audio: true, call: 'talk', pace: 500 }, heard = { calls: 0, bytes: 0, sizes: {}, ms: 0, open: 0, stops: 0, pcm: [] };
const open = id => { if (!books.has(id)) { const m = new Map(); books.set(id, new Book({ get: k => structuredClone(m.get(k)), put: (k, v) => m.set(k, structuredClone(v)), delete: k => m.delete(k), list: p => [...m].filter(([k]) => k.startsWith(p)).map(([, v]) => structuredClone(v)) })); } return books.get(id); };
const FINAL = ['confirmed', 'help', 'noreply', 'failed'];

function start(id, replanId, book) {
  const run = { startedAt: Date.now(), stopped: 0, households: [] }; runs.set(id + replanId, run); const set = (h, state) => { if (!FINAL.includes(h.state)) { h.state = state; h.updatedAt = Date.now(); } };
  setTimeout(() => { run.households = book.replan(replanId).affected.map(guestId => ({ guestId, state: 'queued', tries: 0, audio: false, updatedAt: Date.now() })); run.ready = true; }, 900); let k = 0;
  run.timer = setInterval(() => {
    for (const h of run.households) { let p; try { p = book.guest(h.guestId).plan; } catch {} if (p?.state === 'confirmed') set(h, 'confirmed'); else if (p?.state === 'help') set(h, 'help'); }
    if (run.ready && run.households.every(h => FINAL.includes(h.state))) return clearInterval(run.timer); if (run.stopped > Date.now()) return;
    if (++k % 2) for (const h of run.households.filter(h => h.state === 'queued').slice(0, mode.batch || 1)) { set(h, 'preparing'); h.tries++; } else for (const h of run.households) if (h.state === 'preparing') { set(h, 'ready'); h.audio = true; }
  }, mode.pace);
}
async function api(req, path, body) {
  if (path === '/api/health') return { ok: true, storage: true, ...(mode.aws && { aws: true, voice: mode.voice }) };
  if (path === '/api/weddings') { const id = newId(12), key = newId(32); open(id).create(body, id, await hash(key)); return { id, key }; }
  const m = path.match(/^\/api\/(w|g)\/([a-z2-9]{12})(\/.*)?$/), token = (req.headers.authorization || '').slice(7), book = m && books.get(m[2]); if (!book) throw new Problem(404, 'Not found.'); const [, kind, id, rest] = m;
  if (kind === 'g') { const g = book.byToken(token); if (rest === '/audio') return { url: mode.audio && g.plan?.option ? '/test/note.wav' : null }; if (rest === '/voice') { if (!mode.voice || mode.call === 'noticket') return { ticket: null }; const t = newId(20); tickets.set(t, { id, token }); return { ticket: t }; } if (body) book.guestAct(token, body.type, body.data); return book.guestView(token); }
  if (book.meta.keyHash !== await hash(token)) throw new Problem(404, 'This book doesn’t open with that link. Check you copied all of it.');
  const o = rest?.match(/^\/outreach\/([a-z2-9]+)(\/crash)?$/); if (o) { const run = runs.get(id + o[1]); if (o[2]) { run.stopped = body.on ? Date.now() + (mode.crashMs || 60000) : 0; return { ok: true }; } if (mode.outreachDown) throw new Problem(500, 'Down'); return run ? { running: run.ready ? run.households.some(h => !FINAL.includes(h.state)) : false, startedAt: run.startedAt, households: run.households } : { running: false, startedAt: null, households: [] }; }
  if (body) { if (body.type === 'wedding.delete') { books.delete(id); return { deleted: true }; } const was = body.type === 'replan.approve' && book.replan(body.data.id).status; book.act(body.type, body.data); if (was === 'draft') start(id, body.data.id, book); } return book.hostView();
}
const tone = (hz, sec, rate, from = 0) => Int16Array.from({ length: sec * rate }, (_, i) => Math.sin((i + from) * 2 * Math.PI * hz / rate) * 9000 * Math.min(1, i / 200, (sec * rate - i) / 200));
function wav() { const d = Buffer.from(tone(330, 3, 24000).buffer), h = Buffer.alloc(44); h.write('RIFF'); h.writeUInt32LE(36 + d.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(24000, 24); h.writeUInt32LE(48000, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(d.length, 40); return Buffer.concat([h, d]); }

const server = http.createServer(async (req, res) => {
  const { pathname } = new URL(req.url, 'http://x'), send = (status, type, data) => { res.writeHead(status, { ...HEAD, 'content-type': type, 'cache-control': 'no-store' }); res.end(data); }, json = (b, s = 200) => send(s, 'application/json', JSON.stringify(b)); let raw = ''; for await (const c of req) raw += c;
  if (pathname === '/test/note.wav') return send(200, 'audio/wav', wav());
  if (pathname === '/test') { const body = raw && JSON.parse(raw); if (body?.set) { const run = runs.get(body.set[0] + body.set[1]); Object.assign(run.households.find(h => h.guestId === body.set[2]), { state: body.set[3], updatedAt: Date.now() }); } else if (body) Object.assign(mode, body); return json({ mode, heard }); }
  if (pathname.startsWith('/api/')) { try { return json(await api(req, pathname, req.method === 'POST' ? JSON.parse(raw) : null)); } catch (e) { if (!(e instanceof Problem)) console.error(e); return json({ error: e.message }, e.status || 500); } }
  const file = pathname.startsWith('/w/') ? 'host.html' : pathname.startsWith('/g/') ? 'guest.html' : pathname === '/' ? 'index.html' : pathname.slice(1) + (extname(pathname) ? '' : '.html');
  try { if (file.includes('..')) throw 0; send(200, TYPES[extname(file)] || 'application/octet-stream', await readFile(new URL(file, WEB))); } catch { send(404, TYPES['.html'], await readFile(new URL('404.html', WEB))); }
});
const wss = new WebSocketServer({ noServer: true });
server.on('upgrade', (req, socket, head) => { const u = new URL(req.url, 'http://x'), t = tickets.get(u.searchParams.get('ticket')); tickets.delete(u.searchParams.get('ticket')); if (u.pathname !== '/voice' || !t || mode.call === 'refuse') { socket.end('HTTP/1.1 403 Forbidden\r\n\r\n'); return; } heard.lang = u.searchParams.get('lang'); wss.handleUpgrade(req, socket, head, ws => talk(ws, t)); });
async function talk(ws, { id, token }) {
  const book = books.get(id), json = o => ws.readyState === 1 && ws.send(JSON.stringify(o)), wait = ms => new Promise(r => setTimeout(r, ms)), hi = book.meta.lang === 'hi'; let first = 0; Object.assign(heard, { calls: heard.calls + 1, bytes: 0, sizes: {}, ms: 0, open: heard.open + 1, pcm: [] });
  // The sound is sent in uneven pieces, as a network would, to check the joins.
  const speak = (hz, sec) => { const pcm = tone(hz, sec, 24000); for (let i = 0, n; i < pcm.length; i += n) { n = 300 + i % 700; ws.readyState === 1 && ws.send(pcm.slice(i, i + n)); } };
  ws.on('message', (d, bin) => { if (!bin) { if (JSON.parse(d).type === 'stop') heard.stops++; return; } const now = Date.now(); first ||= now; heard.ms = now - first; heard.bytes += d.length; heard.sizes[d.length] = (heard.sizes[d.length] || 0) + 1; if (heard.pcm.length < 48000) for (let i = 0; i + 1 < d.length; i += 2) heard.pcm.push(d.readInt16LE(i)); });
  ws.on('close', () => heard.open--); await wait(mode.slow || 300); if (mode.call === 'error') { json({ type: 'error', message: 'No model' }); return ws.close(); } json({ type: 'ready' }); if (mode.call === 'drop') { await wait(1200); return ws.terminate(); }
  const v = book.guestView(token), o = v.plan?.option; await wait(400); json({ type: 'text', who: 'nimantran', text: hi ? `नमस्ते। आपका नया रास्ता है ${o.label}।` : `Hello. Your new way there is ${o.label}.` }); speak(440, mode.call === 'interrupt' ? 20 : 2.5);
  if (mode.call === 'interrupt') { await wait(1500); json({ type: 'interrupted' }); json({ type: 'text', who: 'guest', text: 'Wait.' }); return; } if (mode.call === 'hold') return;
  await wait(3600); json({ type: 'text', who: 'guest', text: hi ? 'हाँ, यह ठीक है।' : 'Yes, that works for us.' }); await wait(700);
  if (mode.call === 'lie') json({ type: 'text', who: 'nimantran', text: 'Your plan is confirmed.' }); else book.guestAct(token, 'confirm', { option: o.id });
  json({ type: 'plan', state: 'confirmed' }); json({ type: 'text', who: 'nimantran', text: hi ? 'धन्यवाद, आपका जवाब दर्ज हो गया है।' : 'Thank you, your answer is saved.' }); speak(520, 2); json({ type: 'end', reason: 'done' }); ws.close();
}
server.listen(PORT, () => console.log(`mock on http://localhost:${PORT}`));
