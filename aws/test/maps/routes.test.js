import { test, after, beforeEach } from 'node:test'; import assert from 'node:assert/strict';
import { DeleteTableCommand } from '@aws-sdk/client-dynamodb';
import { store, details, people } from '../core/setup.js';
import { handler } from '../../src/api.js';
import { io } from '../../src/maps/directions.js';
import { DIRECTIONS_PER_MINUTE } from '../../src/maps/routes.js';
import { fakeRoutes, fakePlaces, STATION_ROAD } from './fakes.js';

after(() => store.ddb.send(new DeleteTableCommand({ TableName: store.TABLE })));
let ip = 0; beforeEach(() => { ip++; io.routes = fakeRoutes(); io.places = fakePlaces({ 'Station Road': STATION_ROAD }); });
const call = async (method, path, { token, body } = {}) => {
  const r = await handler({ rawPath: path, headers: { ...(body !== undefined && { 'content-type': 'application/json' }), ...(token && { authorization: 'Bearer ' + token }) }, body: body && JSON.stringify(body), requestContext: { requestId: 'r', http: { method, sourceIp: '10.1.0.' + ip } } });
  return { status: r.statusCode, ...JSON.parse(r.body) };
};
const event = async () => {
  const { id, key } = await call('POST', '/api/events', { body: details() });
  const { guests } = await call('POST', '/api/e/' + id, { token: key, body: { type: 'guests.add', data: { guests: people(2) } } });
  return { id, key, guest: guests[0].token, other: guests[1].token };
};

test('a host marks places and loads the demo venue through the API', async () => {
  const e = await event(), on = `/api/e/${e.id}/places`;
  assert.deepEqual(await call('GET', on, { token: e.key }), { status: 200, places: [] });
  const r = await call('POST', on, { token: e.key, body: { type: 'place.put', data: { id: 'gate-9', kind: 'gate', name: 'Gate 9', lat: 24.6, lng: 73.7 } } }); assert.deepEqual(r.places.map(p => p.id), ['gate-9']);
  assert.equal((await call('POST', on, { token: e.key, body: { type: 'places.demo' } })).places.length, 10);
  assert.equal((await call('POST', on, { token: e.key, body: { type: 'place.remove', data: { id: 'gate-9' } } })).places.length, 9);
  assert.deepEqual(await call('POST', on, { token: e.key, body: { type: 'nope' } }), { status: 400, error: 'Unknown action.' });
  assert.deepEqual(await call('POST', on, { token: e.key, body: { type: 'place.put', data: { kind: 'shop' } } }), { status: 400, error: 'A place is a gate, a lot or a landmark.' });
});

test('only the host can see or change places', async () => {
  const e = await event(), on = `/api/e/${e.id}/places`, NO = 'This book doesn’t open with that link. Check you copied all of it.';
  assert.deepEqual(await call('GET', on, { token: e.guest }), { status: 404, error: NO }); assert.deepEqual(await call('POST', on, { token: 'a'.repeat(32), body: { type: 'places.demo' } }), { status: 404, error: NO });
  assert.deepEqual(await call('GET', on), { status: 404, error: 'This link is incomplete. Copy all of it and try again.' });
  assert.deepEqual(await call('GET', `/api/e/${'a'.repeat(12)}/places`, { token: e.key }), { status: 404, error: NO });
  assert.deepEqual((await call('GET', on, { token: e.key })).places, []);
});

test('the guest on the demo street is sent to gate 2 via lot B', async () => {
  const e = await event(); await call('POST', `/api/e/${e.id}/places`, { token: e.key, body: { type: 'places.demo' } });
  const d = await call('POST', `/api/g/${e.id}/directions`, { token: e.guest, body: { from: 'Station Road' } });
  assert.equal(d.status, 200); assert.equal(d.gate.id, 'gate-2'); assert.equal(d.lot.id, 'lot-b'); assert.equal(new URL(d.link).searchParams.get('destination'), `${d.gate.lat},${d.gate.lng}`);
  assert.deepEqual(d.steps.slice(-3), ['Park in Lot B.', 'Walk to Gate 2.', 'Enter at Gate 2. Ramp on the left of the gate.']);
  const preview = await call('POST', `/api/e/${e.id}/directions`, { token: e.key, body: { from: 'Station Road', lang: 'hi' } }); assert.equal(preview.gate.name, 'गेट 2');
});

test('directions need a guest of this event or its host', async () => {
  const e = await event(), x = await event(), body = { from: 'Station Road' };
  assert.deepEqual(await call('POST', `/api/g/${e.id}/directions`, { token: x.guest, body }), { status: 404, error: 'This link doesn’t work. Ask the family for a new one.' });
  assert.equal((await call('POST', `/api/e/${e.id}/directions`, { token: e.guest, body })).status, 404); assert.equal((await call('POST', `/api/g/${e.id}/directions`, { token: 'short', body })).status, 404);
  assert.deepEqual(await call('POST', `/api/g/${e.id}/directions`, { token: e.guest, body }), { status: 404, error: 'The hosts haven’t marked the gates yet. Ask them.' });
  assert.equal((await call('GET', `/api/g/${e.id}/directions`, { token: e.guest })).status, 404);
});

test('directions are rate limited, since each one makes paid Location calls', async t => {
  const midMinute = Math.floor(Date.now() / 60000) * 60000 + 30000; t.mock.method(Date, 'now', () => midMinute);
  const e = await event(), on = `/api/g/${e.id}/directions`, body = { from: 'Station Road' };
  const all = await Promise.all(Array.from({ length: DIRECTIONS_PER_MINUTE + 1 }, () => call('POST', on, { token: e.guest, body })));
  assert.deepEqual(all.filter(r => r.status === 429).map(r => r.error), ['Too many requests. Wait a minute and try again.']);
  assert.equal(all.filter(r => r.status === 404).length, DIRECTIONS_PER_MINUTE);
});
