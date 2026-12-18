// A real Book in memory, a scripted model in place of Bedrock, and a browser.
import { WebSocket } from 'ws';
import { Book } from '../../../src/event.js';
import { sign } from '../ticket.js';
import { voiceServer } from '../server.js';
export const SECRET = 'a-test-secret-that-is-long-enough-123', ORIGIN = 'https://example.test', W = 'eventtest234', wait = ms => new Promise(r => setTimeout(r, ms));
const NOW = Date.parse('2026-12-26T09:00:00+05:30'), KEY = 'flight|NV214|2026-12-26';
const fly = { mode: 'flight', number: 'nv 214', dep: '2026-12-26T14:00', arr: '2026-12-26T15:20', drop: 'Airport' };
export const train = { label: 'Night train', mode: 'train', number: '12963', dep: '2026-12-26T19:00', arr: '2026-12-27T07:40', drop: 'Station', seats: 20, changes: 0 };

export function sampleEvent(names = ['Nani'], options = [train], invited = { size: 2, rsvp: 'yes', trip: fly }) {
  const m = new Map(), copy = v => v && structuredClone(v);
  const book = new Book({ get: k => copy(m.get(k)), put: (k, v) => m.set(k, copy(v)), delete: k => m.delete(k), list: p => [...m].filter(([k]) => k.startsWith(p)).map(([, v]) => copy(v)) }, () => NOW);
  book.create({ title: 'Meera and Aarav', hosts: [{ name: 'The family' }], venue: 'Lake Garden', city: 'Udaipur', sessions: [{ type: 'main', start: '2026-12-27T17:00' }], lang: 'hi' }, W, 'x');
  book.act('guests.add', { guests: names.map(name => ({ name, ...invited })) });
  const replan = (key = KEY, o = options) => { book.act('replan.draft', { key, options: o }); book.act('replan.approve', { id: book.replans().find(r => r.status === 'draft').id }); };
  if (options) replan();
  return { book, replan, guest: (n = names[0]) => book.guests().find(g => g.name === n) };
}

// script(m) plays the model's part. m.tool() asks for a tool and waits for the answer, m.say() speaks, m.user() is what it heard.
export function model(script) {
  const sent = [], out = []; let wake = () => {}, n = 0, over = false;
  const emit = e => { out.push(e); wake(); }, id = () => 'c' + ++n;
  const until = async (test, ms = 1500) => { for (const t = Date.now(); Date.now() - t < ms; await wait(2)) { const e = sent.find(test); if (e) return e; } throw new Error('The model never got what it waited for'); };
  const m = {
    sent, emit, until, wait,
    user: text => { const contentId = id(); emit({ contentStart: { contentId, type: 'TEXT', role: 'USER', additionalModelFields: '{"generationStage":"FINAL"}' } }); emit({ textOutput: { contentId, content: text } }); emit({ contentEnd: { contentId, type: 'TEXT', stopReason: 'PARTIAL_TURN' } }); },
    say: (text, ms = 100, stop = 'END_TURN') => {
      const t = id(), a = id(); emit({ contentStart: { contentId: t, type: 'TEXT', role: 'ASSISTANT', additionalModelFields: '{"generationStage":"SPECULATIVE"}' } }); emit({ textOutput: { contentId: t, content: text } }); emit({ contentEnd: { contentId: t, type: 'TEXT', stopReason: 'PARTIAL_TURN' } });
      emit({ contentStart: { contentId: a, type: 'AUDIO', role: 'ASSISTANT' } }); for (let x = 0; x < ms; x += 20) emit({ audioOutput: { contentId: a, content: Buffer.alloc(960).toString('base64') } }); if (stop) emit({ contentEnd: { contentId: a, type: 'AUDIO', stopReason: stop } });
    },
    tool: async (toolName, input = {}) => {
      const contentId = id(), toolUseId = 't' + n; emit({ contentStart: { contentId, type: 'TOOL', role: 'TOOL' } }); emit({ toolUse: { contentId, toolName, toolUseId, content: JSON.stringify(input) } }); emit({ contentEnd: { contentId, type: 'TOOL', stopReason: 'TOOL_USE' } });
      const { contentName } = (await until(e => e.contentStart?.toolResultInputConfiguration?.toolUseId === toolUseId)).contentStart; return JSON.parse((await until(e => e.toolResult?.contentName === contentName)).toolResult.content);
    }
  };
  const openStream = async (input, signal) => {
    (async () => { for await (const e of input) sent.push(e); over = true; wake(); })(); signal.addEventListener('abort', () => { over = true; wake(); });
    m.failed = null; m.play = script(m).catch(e => { m.failed = e; wake(); });
    return (async function* () { for (;;) { while (out.length) yield out.shift(); if (m.failed) throw m.failed; if (over) return; await new Promise(r => wake = r); } })();
  };
  return Object.assign(m, { openStream });
}

const FAST = { heard: 60, lead: 20, close: 50 };
export async function open(t, { home = sampleEvent(), brain = model(async () => {}), limits = {}, ...more } = {}) {
  const used = new Set(), logs = [], change = more.change || (async (w, fn) => fn(home.book));
  const { server, stop } = voiceServer({ secret: SECRET, origins: [ORIGIN], read: async (w, fn) => fn(home.book), spend: async c => !used.has(c.nonce) && !!used.add(c.nonce), openStream: brain.openStream, log: o => logs.push(o), limits: { ...FAST, ...limits }, ...more, change });
  await new Promise(r => server.listen(0, '127.0.0.1', r)); t.after(() => stop(0)); const port = server.address().port;
  const ticket = (guest = home.guest()) => sign({ eventId: W, guestId: guest.id }, SECRET);
  function dial({ pass = ticket(), origin = ORIGIN, lang = 'en', mic = true, path = '/voice' } = {}) {
    const ws = new WebSocket(`ws://127.0.0.1:${port}${path}?ticket=${pass}${lang ? '&lang=' + lang : ''}`, { origin }), got = []; let audio = 0, timer;
    ws.on('message', (d, bin) => { if (bin) { audio += d.length; return; } const m = JSON.parse(d); got.push(m); if (m.type === 'ready' && mic) timer = setInterval(() => ws.readyState === 1 && ws.send(Buffer.alloc(640)), 20); });
    const closed = new Promise(r => { ws.on('close', code => { clearInterval(timer); r(code); }); ws.on('error', e => { clearInterval(timer); r(e.message); }); });
    const seen = async (type, ms = 2000) => { for (const t0 = Date.now(); Date.now() - t0 < ms; await wait(3)) { const m = got.find(x => x.type === type); if (m) return m; } throw new Error(`No ${type} in ${JSON.stringify(got)}`); };
    return { ws, got, closed, seen, audio: () => audio };
  }
  return { home, brain, dial, ticket, logs, stop, port };
}
