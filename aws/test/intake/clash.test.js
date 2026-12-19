import test from 'node:test';
import assert from 'node:assert/strict';
import { clashes, io, SOURCE } from '../../src/intake/clash.js';
import { FakeRoutes, ROHIT, entry, NEELKAMAL, LAKEVIEW, LUCKNOW_HALL, JAIPUR_HALL } from './clash-fakes.js';

const NOW = Date.parse('2026-12-18T06:00Z');
const run = (calendar, opts) => clashes(calendar, { now: NOW, ...opts });
const fresh = () => { const r = new FakeRoutes(); io.routes = r; return r; };

test('The 27 Dec clash shows a leave-by time', async () => {
  const routes = fresh();
  const found = await run(ROHIT);
  assert.equal(found.length, 1);
  const [c] = found;
  assert.equal(c.first.eventId, 'card-sangeet'); assert.equal(c.second.eventId, 'card-reception');
  assert.equal(c.city, 'udaipur'); assert.equal(c.overlapMinutes, 180);
  assert.equal(c.travelMinutes, 45); assert.equal(c.leaveBy, '2026-12-27T18:15');
  assert.equal(c.first.start.slice(0, 10), '2026-12-27');
  assert.equal(routes.asked.length, 2);
  assert.deepEqual(routes.asked[0].Origin, [NEELKAMAL.lon, NEELKAMAL.lat]); assert.deepEqual(routes.asked[0].Destination, [LAKEVIEW.lon, LAKEVIEW.lat]);
});

test('traffic at the hour decides the leave-by time', async () => {
  io.routes = new FakeRoutes(({ hour }) => (hour >= 18 ? 4200 : 1200));
  const [c] = await run(ROHIT);
  assert.ok(c.travelMinutes >= 20 && c.travelMinutes <= 70);
  assert.equal(c.leaveBy, new Date(Date.parse('2026-12-27T19:00Z') - c.travelMinutes * 60000).toISOString().slice(0, 16));
  assert.match(io.routes.asked[0].DepartureTime, /^2026-12-27T18:30:00\+05:30$/);
  assert.match(io.routes.asked[1].DepartureTime, /\+05:30$/);
});

test('events that only touch or are far apart do not clash', async () => {
  fresh();
  const a = entry('a', 'A', '2026-12-27T10:00', '2026-12-27T12:00', NEELKAMAL), b = entry('b', 'B', '2026-12-27T12:00', '2026-12-27T14:00', LAKEVIEW);
  assert.deepEqual(await run([a, b]), []);
});

test('an event with no end is taken as three hours long', async () => {
  fresh();
  const a = entry('a', 'A', '2026-12-27T10:00', '', NEELKAMAL), b = entry('b', 'B', '2026-12-27T12:30', '2026-12-27T14:00', LAKEVIEW);
  const [c] = await run([b, a]);
  assert.equal(c.first.eventId, 'a'); assert.equal(c.overlapMinutes, 30);
});

test('two sessions at one venue clash with no travel', async () => {
  const r = fresh();
  const a = entry('a', 'A', '2026-12-27T10:00', '2026-12-27T12:00', NEELKAMAL), b = entry('b', 'B', '2026-12-27T11:00', '2026-12-27T13:00', NEELKAMAL);
  const [c] = await run([a, b]);
  assert.equal(c.travelMinutes, 0); assert.equal(c.leaveBy, '2026-12-27T11:00'); assert.equal(r.asked.length, 0);
});

test('a venue without a place gives a clash but no leave-by time', async () => {
  fresh();
  const a = entry('a', 'A', '2026-12-27T10:00', '2026-12-27T12:00', NEELKAMAL), b = { ...entry('b', 'B', '2026-12-27T11:00', '2026-12-27T13:00', LAKEVIEW), place: null, venue: 'Lakeview Hall, Udaipur' };
  const [c] = await run([a, b]);
  assert.equal(c.leaveBy, null); assert.equal(c.city, 'udaipur'); assert.match(c.reason, /no place/);
});

test('a route that cannot be found is an error, not a made-up time', async () => {
  io.routes = new FakeRoutes(() => null);
  await assert.rejects(run(ROHIT), /No route/);
});

test('entries without a time, and clashes already over, are left out', async () => {
  fresh();
  const dated = entry('a', 'A', '2026-12-27', '', NEELKAMAL), b = entry('b', 'B', '2026-12-27T11:00', '2026-12-27T13:00', LAKEVIEW);
  assert.deepEqual(await run([dated, b]), []);
  assert.deepEqual(await clashes(ROHIT, { now: Date.parse('2026-12-28T00:00Z') }), []);
});

test('different cities get a labelled connection that arrives in time', async () => {
  const r = fresh();
  const a = entry('a', 'Sangeet', '2026-12-27T08:00', '2026-12-27T12:00', NEELKAMAL), b = entry('b', 'Reception', '2026-12-27T11:00', '2026-12-27T14:00', JAIPUR_HALL);
  const [c] = await run([a, b]);
  assert.equal(c.leaveBy, undefined); assert.equal(r.asked.length, 0);
  assert.deepEqual(c.cities, ['udaipur', 'jaipur']); assert.equal(c.connectionsSource, SOURCE); assert.match(SOURCE, /demo/);
  assert.deepEqual(c.connections.map(x => x.number), ['ZZ501']);
  assert.equal(c.connections[0].departs, '2026-12-27T09:00'); assert.equal(c.connections[0].arrives, '2026-12-27T10:00'); assert.equal(c.connections[0].source, SOURCE);
});

test('different cities with no connection in time give an empty list', async () => {
  fresh();
  const a = entry('a', 'A', '2026-12-27T10:00', '2026-12-27T14:00', NEELKAMAL), b = entry('b', 'B', '2026-12-27T11:00', '2026-12-27T14:00', LUCKNOW_HALL);
  const [c] = await run([a, b]);
  assert.deepEqual(c.connections, []);
});
