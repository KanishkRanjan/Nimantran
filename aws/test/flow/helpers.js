// Joins the pretend AWS to the real handlers and the real book.
import { World } from './fakes.js';
process.env.TABLE ||= 'nimantran'; process.env.AUDIO_BUCKET = 'audio'; process.env.QUEUE_URL = 'queue'; process.env.STATE_MACHINE_ARN = 'machine'; process.env.AWS_REGION = 'us-east-1';
export const store = await import('../../src/store.js');
export const state = await import('../../src/flow/state.js');
export const start = await import('../../src/flow/start.js'), outreach = await import('../../src/flow/outreach.js'), settle = await import('../../src/flow/settle.js');

export const stamp = ms => new Date(ms + 330 * 60000).toISOString().slice(0, 16), HOUR = 3600_000;
export function build(seed, options) {
  const w = new World(seed, options); outreach.forget();
  const dead = w.queue({ handler: settle.handler, batch: 5, most: Infinity, seconds: 60 }), queue = w.queue({ handler: outreach.handler, dead, ...options?.queue });
  w.machine({ queue, settle: settle.handler }); w.q = queue; w.dead = dead;
  w.stream(start.handler, (r, sk) => r.eventName === 'INSERT' && sk.startsWith('OUT#'), 100); w.stream(settle.handler, (r, sk) => r.eventName !== 'INSERT' && sk.startsWith('G#'));
  store.ddb.send = w.ddb;
  Object.assign(state.io, { now: () => w.time, sleep: ms => w.sleep(ms), starter: w.starter, polly: w.polly, s3: w.bucket, sqs: { send: c => w.call('sqs', () => { const x = c.input; if (c.constructor.name === 'SendMessageCommand') queue.send({ body: x.MessageBody, group: x.MessageGroupId, dedupe: x.MessageDeduplicationId }); else queue.hide(x.ReceiptHandle, x.VisibilityTimeout); return {}; }) } }); state.io.sfn = w.sfn;
  w.change = (id, fn) => store.change(id, fn, { now: () => w.time });
  return w;
}
// Timers inside the store run on virtual time too, and logs are kept for checking.
export async function within(w, fn) {
  const real = { t: globalThis.setTimeout, l: console.log, e: console.error, r: Math.random, g: crypto.getRandomValues };
  Math.random = w.rnd; crypto.getRandomValues = a => a.map(() => Math.floor(w.rnd() * 256)); // so a seed replays exactly
  globalThis.setTimeout = (f, ms) => w.at(ms, f); console.log = console.error = (...a) => w.logs.push(a.join(' '));
  try {
    let over, out, error; fn().then(v => { over = true; out = v; }, e => { over = true; error = e; });
    for (let idle = 0; !over || w.events.length;) { if (w.events.length) { idle = 0; await w.run(); } else { if (++idle > 2000) throw new Error('The test body never finished'); await new Promise(r => real.t(r, 1)); } if (error) break; } // hashing happens in real time
    if (error) throw error; return out;
  } finally { globalThis.setTimeout = real.t; console.log = real.l; console.error = real.e; Math.random = real.r; crypto.getRandomValues = real.g; }
}
export async function sampleEvent(w, households, lang = 'hi', optionSeats = [60, 60]) {
  const { id, key } = await store.createBook({ title: 'Meera and Aarav', hosts: [{ name: 'Sharma family', phone: '9876543210' }], venue: 'Lake Garden', city: 'Udaipur', sessions: [{ type: 'main', start: stamp(w.time + 40 * HOUR) }], lang }, { now: () => w.time });
  const t = h => stamp(w.time + h * HOUR), trip = { mode: 'flight', number: 'NV 214', dep: t(12), arr: t(14), drop: 'Airport' };
  await w.change(id, b => b.act('guests.add', { guests: Array.from({ length: households }, (_, i) => ({ name: `Secretname ${i}`, phone: '98111' + String(10000 + i), size: 2, rsvp: 'yes', elder: i % 7 === 0, trip })) }));
  const options = [{ label: 'Night train', mode: 'train', number: '12963', dep: t(9), arr: t(20), drop: 'Station', seats: optionSeats[0], changes: 0 }, { label: 'Cars & vans', mode: 'road', dep: t(10), arr: t(16), seats: optionSeats[1], changes: 0 }];
  const approve = async () => { const key = await store.read(id, b => b.hostView().guests.find(g => g.key && g.key !== 'road' && g.rsvp === 'yes')?.key); if (!key) return; let rid; await w.change(id, b => { b.act('replan.draft', { key, options }); rid = b.replans().find(r => r.status === 'draft').id; }); await w.change(id, b => b.act('replan.approve', { id: rid })); return rid; };
  return { id, key, approve, guests: () => store.read(id, b => b.guests()) };
}
