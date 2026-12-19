import { test } from 'node:test'; import assert from 'node:assert/strict';
import { sharer, urgent, notify, canBuzz, SEND_EVERY_MS, BUZZ } from '../web/arrive.js';

function fakeGeo() {
  const g = { watching: null, cleared: [], watchPosition(ok, fail, opts) { g.ok = ok; g.fail = fail; g.opts = opts; g.watching = 7; return 7; }, clearWatch(id) { g.cleared.push(id); g.watching = null; } };
  g.at = (lat, lng, accuracy = 15) => g.ok({ coords: { latitude: lat, longitude: lng, accuracy } });
  return g;
}
const settle = () => new Promise(r => setImmediate(r));

test('the first position carries consent, later ones do not, and positions are spaced out', async () => {
  const geo = fakeGeo(), posted = []; let t = 0;
  const s = sharer({ geo, now: () => t, post: async d => { posted.push(d); return { sharing: true }; } });
  assert.equal(s.start(true), true); assert.equal(s.on, true); assert.equal(geo.opts.enableHighAccuracy, true);
  await geo.at(24.7, 73.7); t += 1000; await geo.at(24.71, 73.7); t += SEND_EVERY_MS; await geo.at(24.72, 73.7); await settle();
  assert.deepEqual(posted, [{ lat: 24.7, lng: 73.7, accuracy: 15, consent: true }, { lat: 24.72, lng: 73.7, accuracy: 15 }]);
});

test('consent is offered again if the first send fails for a reason other than a refusal', async () => {
  const geo = fakeGeo(), posted = []; let t = 0, fail = true;
  const s = sharer({ geo, now: () => t, post: async d => { posted.push(d); if (fail) { fail = false; throw Object.assign(new Error('No connection'), { status: 0 }); } return { sharing: true }; } });
  s.start(true); await geo.at(1, 2); t += SEND_EVERY_MS; await geo.at(1, 2); await settle();
  assert.equal(posted[1].consent, true); assert.equal(s.on, true);
});

test('sharing stops when the server refuses, says it stopped, or the phone denies location', async () => {
  for (const [why, run] of [
    ['refused', async (geo, set) => { set(async () => { throw Object.assign(new Error('You’ve reached'), { status: 409 }); }); await geo.at(1, 2); }],
    ['server', async (geo, set) => { set(async () => ({ sharing: false })); await geo.at(1, 2); }],
    ['denied', async geo => geo.fail({ code: 1 })],
  ]) {
    const geo = fakeGeo(), stops = []; let post = async () => ({ sharing: true });
    const s = sharer({ geo, post: d => post(d), onStop: w => stops.push(w) });
    s.start(true); await run(geo, p => { post = p; }); await settle();
    assert.equal(s.on, false, why); assert.deepEqual(stops, [why]); assert.deepEqual(geo.cleared, [7]);
  }
});

test('a phone without location says so, and stop is safe to call twice', () => {
  assert.equal(sharer({ geo: undefined, post: async () => {} }).start(true), false);
  const geo = fakeGeo(), stops = [], s = sharer({ geo, post: async () => ({}), onStop: w => stops.push(w) });
  s.start(); s.stop('user'); s.stop('user');
  assert.deepEqual(stops, ['user']); assert.equal(s.on, false);
});

test('an arrival marked as an alert, a helpline emergency or a late arrival after a re-plan buzzes the hosts', () => {
  const ev = detail => ({ type: 'event', kind: 'guest.arrived', detail });
  assert.equal(urgent(ev({ alert: true })), true);
  assert.equal(urgent(ev({ alert: false })), false);
  assert.equal(urgent({ type: 'event', kind: 'news.match', detail: { alert: true } }), false);
  assert.equal(urgent({ type: 'book' }), false);
  assert.equal(urgent({ type: 'event', kind: 'helpline.emergency', detail: { eventId: 'e', guestId: 'g' } }), true);
  assert.equal(urgent({ type: 'event', kind: 'helpline.handover', detail: { eventId: 'e', guestId: 'g' } }), false);
  assert.equal(urgent({ type: 'event', kind: 'host.alert', detail: { kind: 'late.arrival', guestId: 'g' } }), true);
  assert.equal(urgent({ type: 'event', kind: 'host.alert', detail: { kind: 'replan.drafted', guestIds: ['g'] } }), false);
  const shown = [], buzzed = [];
  class N { static permission = 'granted'; constructor(t) { shown.push(t); } }
  assert.equal(notify('Nani ji just reached Gate 2', { N, vibrate: p => buzzed.push(p) }), true);
  assert.deepEqual(shown, ['Nani ji just reached Gate 2']); assert.deepEqual(buzzed, [BUZZ]);
  assert.equal(notify('x', { N: { permission: 'denied' }, vibrate: undefined }), false);
  assert.equal(canBuzz({ permission: 'default' }), true); assert.equal(canBuzz({ permission: 'granted' }), false); assert.equal(canBuzz(undefined), false);
});
