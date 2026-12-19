import { test } from 'node:test'; import assert from 'node:assert/strict';
import { build, within, sampleEvent, state, store, stamp, HOUR } from './helpers.js';
import * as replan from '../../src/flow/replan.js';
import { sign, verify } from '../../voice/ticket.js';

const run = (fn, seed = Number(process.env.SEED) || 1) => { const w = build(seed); return within(w, () => fn(w)); };
const SECRET = 's'.repeat(40);

function wire(w) {
  const sent = [];
  Object.assign(replan.io, { now: () => w.time, change: (id, fn) => w.change(id, fn), events: { send: async c => { sent.push(...c.input.Entries.map(e => ({ type: e.DetailType, source: e.Source, ...JSON.parse(e.Detail) }))); return { FailedEntryCount: 0 }; } }, movePickup: null, firstSession: m => m.start });
  w.stream(replan.handler, (r, sk) => r.eventName === 'INSERT' && sk.startsWith('OUT#'));
  return sent;
}
const alternatives = (w, hours) => hours.map((h, i) => ({ mode: 'train', number: `9020${i + 1}`, dep: stamp(w.time + (h - 8) * HOUR), arr: stamp(w.time + h * HOUR), simulated: true }));
const disruption = (b, guest, extra = {}) => ({ id: 'evt-1', 'detail-type': 'replan.simulated', detail: { eventId: b.id, guestIds: [guest.id], ...extra } });

test('a simulated cancellation is drafted, approved by the host, moved, offered a call, and the late arrival alerted', () => run(async w => {
  const sent = wire(w), b = await sampleEvent(w, 4), [g] = await b.guests();
  replan.io.alternatives = () => alternatives(w, [30]); replan.io.firstSession = () => stamp(w.time + 24 * HOUR);
  assert.equal(await replan.onDisruption(disruption(b, g)), 'drafted');
  const draft = await store.read(b.id, k => k.replans()); assert.equal(draft.length, 1); assert.equal(draft[0].status, 'draft'); assert.ok(draft[0].options.every(o => o.label.endsWith('(simulated)')));
  assert.deepEqual(sent.map(e => [e.type, e.kind, e.simulated]), [['host.alert', 'replan.drafted', true]]);
  assert.ok(![...w.db.keys()].some(k => k.includes('|OUT#')));
  await w.change(b.id, k => k.act('replan.approve', { id: draft[0].id })); await w.sleep(30_000);
  const rid = draft[0].id, guests = await b.guests();
  assert.ok(guests.every(x => x.plan.state !== 'planned' || x.plan.option === 'o1'));
  const picks = [...w.db.values()].filter(i => i.sk.startsWith('PICK#')); assert.equal(picks.length, 4); assert.ok(picks.every(p => p.state === 'moved' && p.replanId === rid && p.drop === 'Station'));
  const calls = sent.filter(e => e.type === 'replan.call.offered'); assert.equal(calls.length, 4); assert.ok(calls.every(c => c.purpose === 'plan' && verify(sign({ eventId: b.id, guestId: c.guestId, purpose: c.purpose }, SECRET), SECRET).purpose === 'plan'));
  const late = sent.filter(e => e.kind === 'late.arrival'); assert.equal(late.length, 4); assert.ok(late.every(a => a.eventId === b.id && a.replanId === rid && a.arr > a.sessionStart));
  for (const x of guests) await w.change(b.id, k => k.guestAct(x.token, 'confirm', { option: x.plan.option })); await w.sleep(5_000);
  const list = await state.listOutreach(b.id, rid); assert.ok(list.households.every(h => h.state === 'confirmed'), JSON.stringify(list.households));
  assert.equal(list.households.length, 4);
}));

test('an arrival before the first session raises no alert, and a repeated approval stream changes nothing', () => run(async w => {
  const sent = wire(w), b = await sampleEvent(w, 2), [g] = await b.guests();
  replan.io.alternatives = () => alternatives(w, [20]);
  await replan.onDisruption(disruption(b, g)); const [r] = await store.read(b.id, k => k.replans());
  await w.change(b.id, k => k.act('replan.approve', { id: r.id })); await w.sleep(30_000);
  assert.equal(sent.filter(e => e.kind === 'late.arrival').length, 0); const picks = [...w.db.values()].filter(i => i.sk.startsWith('PICK#')).length;
  assert.deepEqual(await replan.afterApproval({ eventId: b.id, replanId: r.id }), { moved: 2, offered: 2, late: 0 }); assert.equal([...w.db.values()].filter(i => i.sk.startsWith('PICK#')).length, picks);
}));

test('the same disruption twice makes one draft, and a stranger event makes none', () => run(async w => {
  const sent = wire(w), b = await sampleEvent(w, 2), [g] = await b.guests(); replan.io.alternatives = () => alternatives(w, [20]);
  assert.equal(await replan.onDisruption(disruption(b, g)), 'drafted'); assert.equal(await replan.onDisruption(disruption(b, g)), 'already handled');
  assert.equal((await store.read(b.id, k => k.replans())).length, 1); assert.equal(sent.filter(e => e.kind === 'replan.drafted').length, 1);
  assert.equal(await replan.onDisruption({ 'detail-type': 'guest.arrived', detail: { eventId: b.id } }), 'ignored');
  assert.equal(await replan.onDisruption({ id: 'x', 'detail-type': 'news.match', detail: { eventId: b.id, guestIds: ['nobody'], story: { headline: 'h' } } }), 'nobody affected');
}));

test('radar.planb uses its own alternatives and news.match falls back to the simulated feed', () => run(async w => {
  wire(w); const b = await sampleEvent(w, 2), [g] = await b.guests(); replan.io.alternatives = () => alternatives(w, [20, 22]);
  await replan.onDisruption({ id: 'p1', 'detail-type': 'radar.planb', detail: { eventId: b.id, guestIds: [g.id], alternatives: [{ mode: 'bus', number: 'ZB1', dep: stamp(w.time + 13 * HOUR), arr: stamp(w.time + 20 * HOUR), simulated: true }], simulated: true } });
  let [r] = await store.read(b.id, k => k.replans()); assert.deepEqual(r.options.map(o => [o.number, o.drop]), [['ZB1', 'Bus stand']]);
  await replan.onDisruption({ id: 'n1', 'detail-type': 'news.match', detail: { eventId: b.id, guestIds: [g.id], story: { headline: 'Fog' } } });
  [r] = await store.read(b.id, k => k.replans()); assert.deepEqual(r.options.map(o => o.number), ['90201', '90202']);
}));
