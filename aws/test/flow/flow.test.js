import { test } from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
import { build, within, sampleEvent, state, store, start, settle, HOUR } from './helpers.js'; import { voiceNote, clockHi, clockEn, xml } from '../../src/flow/words.js';
const { FINAL } = state, rowsOf = w => [...w.db.values()].filter(i => i.sk.startsWith('O#'));
const run = (fn, options, seed = Number(process.env.SEED) || 1) => { const w = build(seed, options); return within(w, () => fn(w)); };
const list = (w, b, r) => state.listOutreach(b.id, r);

test('a quiet plan: everyone gets a voice note, answers close at once, and the rest are for the family to ring', () => run(async w => {
  const b = await sampleEvent(w, 6), r = await b.approve(); await w.sleep(20_000);
  let now = await list(w, b, r); assert.ok(now.running); assert.deepEqual(now.households.map(h => [h.state, h.audio, h.tries]), Array(6).fill(['ready', true, 1]));
  assert.equal(w.calls.polly, 1 + new Set((await b.guests()).map(g => g.plan.option)).size - 1); // one recording per route
  const [x, y] = await b.guests(); await w.change(b.id, k => k.guestAct(x.token, 'confirm', { option: x.plan.option })); await w.change(b.id, k => k.guestAct(y.token, 'help')); await w.sleep(5_000);
  now = await list(w, b, r); const of = id => now.households.find(h => h.guestId === id).state; assert.equal(of(x.id), 'confirmed'); assert.equal(of(y.id), 'help');
  assert.equal([...w.tasks.values()].filter(t => t.answered).length, 2); await w.sleep(7 * HOUR);
  now = await list(w, b, r); assert.equal(now.running, false); assert.equal(now.households.filter(h => h.state === 'noreply').length, 4); assert.deepEqual([...w.runs.values()].map(x => [x.state, x.output]), [['done', { confirmed: 1, help: 1, noreply: 4 }]]);
}));
test('households with no seat at approval go straight to help and cost nothing', () => run(async w => {
  const b = await sampleEvent(w, 4, 'en', [2, 1]), r = await b.approve(); await w.sleep(20_000); const s = (await list(w, b, r)).households.map(h => h.state).sort(); assert.deepEqual(s, ['help', 'help', 'help', 'ready']); assert.equal(w.sent.length, 1);
}));
test('the crash switch breaks the worker before and after the note is stored, and everyone still gets theirs', () => run(async w => {
  const b = await sampleEvent(w, 20), other = await sampleEvent(w, 3), p = b.approve(), r = await p; await state.setCrash(b.id, r, true); const o = await other.approve(); await w.sleep(30_000);
  const mid = (await list(w, b, r)).households; assert.ok(mid.every(h => h.state === 'preparing' && h.tries >= 2)); assert.ok((await list(w, other, o)).households.every(h => h.state === 'ready'));
  const stored = [...w.s3.keys()].filter(k => k.includes(b.id)).length; assert.ok(stored > 0); assert.ok(w.logs.some(l => l.includes('DemoCrash')));
  await w.sleep(60_000); const end = (await list(w, b, r)).households; assert.ok(end.every(h => h.state === 'ready' && h.tries <= 6), JSON.stringify(end)); assert.equal(w.dead.list.length, 0);
}));
test('switching the crash off early works, and a missing plan is refused', () => run(async w => {
  const b = await sampleEvent(w, 2), r = await b.approve(); await state.setCrash(b.id, r, true); assert.ok(await state.crashing(b.id, r)); await state.setCrash(b.id, r, false); assert.ok(!await state.crashing(b.id, r)); await assert.rejects(state.setCrash(b.id, 'nothere', true), e => e.status === 404);
}));
test('when no voice note can ever be made, the dead-letter queue marks them failed and the run ends', () => run(async w => {
  state.io.polly = { send: async () => { throw Object.assign(new Error('x'), { name: 'Broken' }); } };
  const b = await sampleEvent(w, 5), r = await b.approve(); await w.sleep(HOUR); const l = await list(w, b, r); assert.ok(l.households.every(h => h.state === 'failed' && !h.audio && h.tries === 10)); assert.equal(w.runs.get(`${b.id}-${r}`).state, 'done');
}));
test('a new route from the family gets a new voice note', () => run(async w => {
  const b = await sampleEvent(w, 2), r = await b.approve(); await w.sleep(10_000); const [g] = await b.guests(), to = g.plan.option === 'o1' ? 'o2' : 'o1'; assert.equal(w.s3.get(state.audioKey(b.id, r, g.id)).option, g.plan.option);
  await w.change(b.id, k => k.act('plan.assign', { id: g.id, option: to })); await w.sleep(10_000); assert.equal(w.s3.get(state.audioKey(b.id, r, g.id)).option, to); assert.equal((await list(w, b, r)).households.find(h => h.guestId === g.id).state, 'ready');
}));
test('if the run never starts, the list says so instead of waiting for ever', () => run(async w => {
  const b = await sampleEvent(w, 3); w.feeds.length = 0; const r = await b.approve(); assert.ok((await list(w, b, r)).households.every(h => h.state === 'queued')); await w.sleep(HOUR); const l = await list(w, b, r); assert.equal(l.running, false); assert.ok(l.households.every(h => h.state === 'failed'));
}));
// Runs something at the worst moment: just after the flow has read the book, before it writes.
const after = (n, fn) => { const real = state.io.read; let at = 0; state.io.read = async (...a) => { const v = await real(...a); if (++at === n) { state.io.read = real; await fn(); } return v; }; };
const yes = (w, b, g) => w.change(b.id, k => k.guestAct(g.token, 'confirm', { option: g.plan.option }));
test('a confirmation between the last look and the last write wins', () => run(async w => {
  const b = await sampleEvent(w, 3), r = await b.approve(); await w.sleep(10_000); w.feeds.length = 0; const [g] = await b.guests(); let hit = false; after(1, async () => { hit = true; await yes(w, b, g); });
  assert.deepEqual(await settle.handler({ action: 'sweep', eventId: b.id, replanId: r }), { confirmed: 1, noreply: 2 }); assert.ok(hit);
}));
test('a book erased between a look and a write stays erased', () => run(async w => {
  w.q.send = () => {}; let erased = 0; // no worker, so the next read of the book is ours
  const b = await sampleEvent(w, 3); w.feeds.length = 0; const r = await b.approve(), ids = w.db.get(`E#${b.id}|OUT#${r}`).guestIds, gone = () => [...w.db.keys()].every(k => !k.startsWith('E#' + b.id));
  after(1, async () => { await store.removeBook(b.id); erased++; }); assert.equal(await start.begin({ eventId: b.id, replanId: r, guestIds: ids }), 'erased'); assert.ok(gone()); assert.equal(w.runs.size, 0);
  const c = await sampleEvent(w, 3), q = await c.approve(), id = w.db.get(`E#${c.id}|OUT#${q}`).guestIds; await start.begin({ eventId: c.id, replanId: q, guestIds: id }); for (const g of await c.guests()) await yes(w, c, g);
  const list = await state.rows(c.id, q); assert.equal(list.length, 3); after(1, async () => { await store.removeBook(c.id); erased++; }); await state.settle(c.id, list); assert.equal(erased, 2); await state.made(list[0], 'o1'); assert.equal(await state.claim(c.id, q, id[0], 't'), null); assert.ok([...w.db.keys()].every(k => !k.startsWith('E#' + c.id)));
  assert.deepEqual(await settle.handler({ action: 'sweep', eventId: c.id, replanId: q }), {});
}));
test('an answer that beats the task token is found by the worker, with no help from the stream', () => run(async w => {
  const b = await sampleEvent(w, 4); w.feeds.length = 1; const send = w.q.send, held = []; w.q.send = m => held.push(m); const r = await b.approve(); await w.sleep(10_000); assert.equal(held.length, 4);
  for (const g of await b.guests()) await yes(w, b, g); held.forEach(send); await w.sleep(10_000);
  const l = await list(w, b, r); assert.ok(l.households.every(h => h.state === 'confirmed' && !h.audio)); assert.ok([...w.tasks.values()].every(t => t.answered)); assert.equal(w.s3.size, 0);
}));
test('800 households fit: small input, unique queue ids, seconds to finish', () => run(async w => {
  const b = await sampleEvent(w, 800, 'hi', [500, 500]), t = w.time; await b.approve(); await w.sleep(15 * 60_000);
  const all = rowsOf(w); assert.equal(all.length, 800); assert.ok(all.every(r => ['ready', 'help'].includes(r.state))); assert.ok([...w.runs.values()][0].input.length < 20_000); assert.ok(w.calls.polly <= 2);
  assert.ok(Math.max(...all.map(r => r.updatedAt)) - t < 10 * 60_000);
}));
test('waits stop an hour before the first route leaves', () => {
  const now = Date.parse('2026-12-26T09:00:00+05:30'), book = dep => ({ replans: new Map([['r', { options: [{ id: 'o1', dep }, { id: 'o2', dep: '2026-12-28T09:30' }] }]]) }), f = (dep, most) => start.waitFor(book(dep), 'r', now, most);
  assert.equal(f('2026-12-26T12:00', 21600), 7200); assert.equal(f('2026-12-27T12:00', 21600), 21600); assert.equal(f('2026-12-26T09:10', 21600), 900); assert.equal(f('2026-12-26T12:00', 120), 120);
});
test('what the book says', () => {
  const a = (g, r = 'r') => { const x = state.answer(g, r); return x && [x.state, x.why]; }, p = (s, more) => ({ plan: { replan: 'r', option: 'o1', state: s, ...more } });
  assert.deepEqual(a(p('confirmed')), ['confirmed', '']); assert.deepEqual(a(p('help', { why: 'asked' })), ['help', 'asked']); assert.equal(a(p('planned')), null); assert.equal(a(p('sent')), null);
  assert.deepEqual(a(undefined), ['noreply', 'removed']); assert.deepEqual(a({}), ['noreply', 'changed']); assert.deepEqual(a(p('confirmed'), 'old'), ['noreply', 'replaced']); assert.deepEqual(a({ ...p('sent'), arrived: 1 }), ['noreply', 'arrived']);
});
test('the voice note says the plan in plain words, escaped', () => {
  assert.deepEqual(['T19:00', 'T07:40', 'T12:30', 'T13:30', 'T02:30', 'T00:05', 'T20:30'].map(t => clockHi('2026-12-26' + t)), ['शाम 7 बजे', 'सुबह 7 बजकर 40 मिनट', 'दोपहर साढ़े 12 बजे', 'दोपहर डेढ़ बजे', 'रात ढाई बजे', 'रात 12 बजकर 5 मिनट', 'रात साढ़े 8 बजे']);
  assert.deepEqual(['T19:00', 'T07:40', 'T00:05'].map(t => clockEn('2026-12-26' + t)), ['7 o’clock in the evening', '7:40 in the morning', '12:05 at night']);
  const meta = { title: 'Meera and A&A <b>', hosts: [{ name: 'Sharma family' }], lang: 'hi' }, o = { id: 'o1', label: 'Night "train"', mode: 'train', number: '12963', dep: '2026-12-26T19:00', arr: '2026-12-27T07:40', drop: 'Station', changes: 1 }, r = { key: 'flight|NV214|2026-12-26' };
  const hi = voiceNote(meta, r, o).ssml, en = voiceNote({ ...meta, lang: 'en' }, r, { ...o, changes: 0 }).ssml;
  for (const s of ['A&amp;A &lt;b&gt;', 'N V 2 1 4 रद्द', 'ट्रेन नंबर 1 2 9 6 3', '26 दिसंबर, शाम 7 बजे', '27 दिसंबर, सुबह 7 बजकर 40 मिनट', '1 बार बदलना']) assert.ok(hi.includes(s), s); for (const s of ['26 December', '7:40 in the morning', 'at the railway station', 'Flight N V 2 1 4']) assert.ok(en.includes(s), s);
  for (const s of [hi, en]) { assert.match(s, /^<speak>(<s>[^<>]+<\/s>)+<\/speak>$/); assert.ok(!/undefined|null/.test(s)); } assert.equal(xml('a\u0000\uD800b'), 'ab');
});
test('the definition: every path leads to the last step, and placeholders are known', () => {
  const text = readFileSync(new URL('../../src/flow/definition.asl.json', import.meta.url), 'utf8'), d = JSON.parse(text);
  assert.deepEqual([...new Set(text.match(/\$\{\w+\}/g))].sort(), ['${QueueUrl}', '${SettleFunctionArn}']); const m = d.States[d.StartAt]; assert.equal(m.Next, m.Catch[0].Next); assert.ok(d.States[m.Next].End);
  for (const s of Object.values(m.ItemProcessor.States)) for (const n of [s.Next, ...(s.Catch || []).map(c => c.Next)].filter(Boolean)) assert.ok(m.ItemProcessor.States[n]);
});
test('moving a household away and back during a crash never leaves the wrong recording marked as right', async () => {
  for (let seed = 1; seed <= 25; seed++) await run(async w => {
    const b = await sampleEvent(w, 3), r = await b.approve(); await w.sleep(15_000); const [g] = await b.guests(), from = g.plan.option, to = from === 'o1' ? 'o2' : 'o1', key = state.audioKey(b.id, r, g.id);
    const right = () => { const row = w.db.get(`E#${b.id}|O#${r}#${g.id}`); if (row.note) assert.equal(w.s3.get(key).option, row.note, `seed ${seed}`); return row.note; };
    const move = option => w.change(b.id, x => x.act('plan.assign', { id: g.id, option }));
    await state.setCrash(b.id, r, true); await move(to); for (let i = 0; i < 8; i++) { await w.sleep(1000); right(); } await move(from); for (let i = 0; i < 30; i++) { await w.sleep(5000); right(); }
    assert.equal(right(), from, `seed ${seed}`);
  }, seed);
});
test('a household with no seat gets a voice note once the family finds it a route', () => run(async w => {
  const b = await sampleEvent(w, 4, 'en', [2, 1]), r = await b.approve(); await w.sleep(20_000); const on = (await b.guests()).find(g => g.plan.option), off = (await b.guests()).find(g => !g.plan.option);
  await w.change(b.id, x => { x.act('guest.remove', { id: on.id }); x.act('plan.assign', { id: off.id, option: 'o1' }); }); await w.sleep(60_000);
  assert.equal(w.db.get(`E#${b.id}|O#${r}#${off.id}`).note, 'o1');
}));
test('the wait counts every route, because someone may be moved to it later', () => {
  const now = Date.parse('2026-12-26T09:00:00+05:30'), book = { replans: new Map([['r', { options: [{ id: 'o1', dep: '2026-12-26T19:00' }, { id: 'o2', dep: '2026-12-26T12:00' }] }]]) };
  assert.equal(start.waitFor(book, 'r', now, 6 * 3600), 2 * 3600);
});
