import { test, after, beforeEach } from 'node:test'; import assert from 'node:assert/strict';
import { DeleteTableCommand } from '@aws-sdk/client-dynamodb';
import { store, details, people, trip, ist } from '../core/setup.js';
import { handler } from '../../src/api.js';
import { io } from '../../src/maps/pickups.js';
import { fakeGeo } from './pickups-fakes.js';

after(() => store.ddb.send(new DeleteTableCommand({ TableName: store.TABLE })));
let ip = 0; beforeEach(() => { ip++; io.geo = fakeGeo(); });
const call = async (method, path, { token, body } = {}) => {
  const r = await handler({ rawPath: path, headers: { ...(body !== undefined && { 'content-type': 'application/json' }), ...(token && { authorization: 'Bearer ' + token }) }, body: body && JSON.stringify(body), requestContext: { requestId: 'r', http: { method, sourceIp: '10.2.0.' + ip } } });
  return { status: r.statusCode, ...JSON.parse(r.body) };
};
const later = (stamp, minutes) => new Date(Date.parse(stamp + ':00Z') + minutes * 60000).toISOString().slice(0, 16);
const event = async gap => {
  const { id, key } = await call('POST', '/api/events', { body: details() });
  const first = people(1, 2)[0], second = { ...people(1, 2)[0], name: 'G1', trip: { ...trip, arr: later(trip.arr, gap) } };
  const { guests } = await call('POST', '/api/e/' + id, { token: key, body: { type: 'guests.add', data: { guests: [first, second] } } });
  return { id, key, guest: guests[0].token, ids: guests.map(g => g.id) };
};

test('a host sees the cars and the travel desk, by id', async () => {
  const e = await event(10), r = await call('GET', `/api/e/${e.id}/pickups`, { token: e.key });
  assert.equal(r.status, 200); assert.equal(r.cars.length, 1);
  assert.deepEqual(r.cars[0].who.map(w => w.id).sort(), e.ids.slice().sort()); assert.equal(r.cars[0].load, 4); assert.equal(r.cars[0].from, 'Airport');
  assert.deepEqual(r.desk[0].guests.flatMap(g => g.cars), [1, 1]);
  assert.equal(JSON.stringify(r).includes('G0'), false);
});

test('only the host key can read pickups', async () => {
  const e = await event(10), on = `/api/e/${e.id}/pickups`, NO = 'This book doesn’t open with that link. Check you copied all of it.';
  assert.deepEqual(await call('GET', on, { token: 'a'.repeat(32) }), { status: 404, error: NO });
  assert.deepEqual(await call('GET', on, { token: e.guest }), { status: 404, error: NO });
  assert.equal((await call('GET', on)).status, 404);
});

test('guests at the same station within 60 minutes share a car', async () => {
  const e = await event(60), r = await call('GET', `/api/e/${e.id}/pickups`, { token: e.key });
  assert.equal(r.cars.length, 1);
});

test('a guest 61 minutes later gets another car', async () => {
  const e = await event(61), r = await call('GET', `/api/e/${e.id}/pickups`, { token: e.key });
  assert.deepEqual(r.cars.map(c => c.no), [1, 2]);
});

test('pickups are rate limited', async t => {
  const midMinute = Math.floor(Date.now() / 60000) * 60000 + 30000; t.mock.method(Date, 'now', () => midMinute);
  const e = await event(10), all = await Promise.all(Array.from({ length: 13 }, () => call('GET', `/api/e/${e.id}/pickups`, { token: e.key })));
  assert.equal(all.filter(r => r.status === 429).length, 1);
});
