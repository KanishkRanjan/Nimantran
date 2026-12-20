import { test, after } from 'node:test'; import assert from 'node:assert/strict';
import { DeleteTableCommand } from '@aws-sdk/client-dynamodb';
import { store, details, people } from '../core/setup.js';
import { routes, MAX_ENTRIES } from '../../src/intake/clash-routes.js';
import { io } from '../../src/intake/clash.js';
import { FakeRoutes, ROHIT } from './clash-fakes.js';

after(() => store.ddb.send(new DeleteTableCommand({ TableName: store.TABLE })));
const [clashRoute] = routes;
const call = async (id, token, body) => {
  try { return { status: 200, ...await clashRoute.run({ params: [id], token, body }) }; } catch (e) { return { status: e.status, error: e.message }; }
};
const setup = async () => {
  const { id } = await store.createBook(details());
  await store.change(id, b => b.act('guests.add', { guests: people(1) }));
  return { id, guest: await store.read(id, b => b.guests()[0].token) };
};
const asked = ROHIT.map(({ title, start, end, venue, place, eventId }) => ({ title, start, end, venue, place, eventId }));

test('the route is guest side with a limit', () => {
  assert.equal(clashRoute.method, 'POST'); assert.deepEqual(clashRoute.limit, ['clashes', 10]);
  assert.deepEqual('/api/g/abcdefghjkmn/clashes'.match(clashRoute.path).slice(1), ['abcdefghjkmn']);
});

test('the 27 Dec clash returns a leave-by time from the faked route', async () => {
  io.routes = new FakeRoutes(); const { id, guest } = await setup();
  const r = await call(id, guest, { calendar: asked });
  assert.equal(r.status, 200); assert.equal(r.clashes.length, 1);
  assert.equal(r.clashes[0].leaveBy, '2026-12-27T18:15'); assert.equal(r.clashes[0].travelMinutes, 45);
  assert.deepEqual(Object.keys(r), ['status', 'clashes']);
});

test('no clash returns an empty list', async () => {
  io.routes = new FakeRoutes(); const { id, guest } = await setup();
  assert.deepEqual(await call(id, guest, { calendar: [asked[0], asked[2]] }), { status: 200, clashes: [] });
  assert.deepEqual(await call(id, guest, { calendar: [] }), { status: 200, clashes: [] });
});

test('a bad token or another event is a 404', async () => {
  io.routes = new FakeRoutes(); const a = await setup(), b = await setup();
  assert.equal((await call(a.id, b.guest, { calendar: asked })).status, 404);
  assert.equal((await call(a.id, 'short', { calendar: asked })).status, 404);
  assert.equal((await call(a.id, undefined, { calendar: asked })).status, 404);
});

test('a bad body is a 400 a person can act on', async () => {
  const { id, guest } = await setup(), bad = async calendar => call(id, guest, { calendar });
  assert.equal((await call(id, guest, {})).status, 400);
  assert.equal((await call(id, guest, undefined)).status, 400);
  assert.match((await bad([{ start: '2026-12-27T18:00' }])).error, /Entry 1: add a title/);
  assert.match((await bad([{ title: 'A', start: '27 Dec' }])).error, /Entry 1: the start time must look like 2026-12-27T18:00/);
  assert.match((await bad([{ title: 'A', start: '2026-12-27T18:00', end: 'late' }])).error, /end time/);
  assert.match((await bad([{ title: 'x'.repeat(201), start: '2026-12-27T18:00' }])).error, /at most 200/);
  assert.match((await bad([{ title: 'A', start: '2026-12-27T18:00', place: { lat: 'a', lon: 1 } }])).error, /latitude and a longitude/);
  assert.match((await bad(Array.from({ length: MAX_ENTRIES + 1 }, () => asked[0]))).error, /at most 50/);
  assert.match((await bad(['x'])).error, /Entry 1/);
});

test('a route failure gives a leave-by of null and a reason, not a 500', async () => {
  io.routes = { send: async () => { throw new Error('down'); } }; const { id, guest } = await setup();
  const r = await call(id, guest, { calendar: asked });
  assert.equal(r.status, 200); assert.equal(r.clashes.length, 1);
  assert.equal(r.clashes[0].leaveBy, null); assert.equal(r.clashes[0].travelMinutes, null); assert.match(r.clashes[0].reason, /not available/);
});
