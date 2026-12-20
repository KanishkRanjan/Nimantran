import { test, after, beforeEach } from 'node:test'; import assert from 'node:assert/strict';
import { DeleteTableCommand } from '@aws-sdk/client-dynamodb';
import { store, details, people } from '../core/setup.js';
import { handler } from '../../src/api.js';
import { io, RULE, RAINY_DAY } from '../../src/risk/weather.js';

after(() => store.ddb.send(new DeleteTableCommand({ TableName: store.TABLE })));
const urls = [];
const history = (start, end) => {
  const time = []; for (let t = Date.parse(start); t <= Date.parse(end); t += 86400000) time.push(new Date(t).toISOString().slice(0, 10));
  return { daily: { time, temperature_2m_max: time.map(() => 16), temperature_2m_min: time.map(() => 4), precipitation_sum: time.map(() => 0) } };
};
let ip = 0; beforeEach(() => {
  ip++; urls.length = 0;
  io.fetch = async url => { urls.push(url); return { ok: true, json: async () => history(...url.match(/start_date=([\d-]+)&end_date=([\d-]+)/).slice(1)) }; };
});
const call = async (method, path, { token, body } = {}) => {
  const r = await handler({ rawPath: path, headers: { ...(body !== undefined && { 'content-type': 'application/json' }), ...(token && { authorization: 'Bearer ' + token }) }, body: body && JSON.stringify(body), requestContext: { requestId: 'r', http: { method, sourceIp: '10.3.0.' + ip } } });
  return { status: r.statusCode, ...JSON.parse(r.body) };
};
const event = async (marked = true) => {
  const { id, key } = await call('POST', '/api/events', { body: details() });
  const { guests } = await call('POST', '/api/e/' + id, { token: key, body: { type: 'guests.add', data: { guests: people(3, 2) } } });
  if (marked) await call('POST', `/api/e/${id}/places`, { token: key, body: { type: 'places.demo' } });
  return { id, key, guest: guests[0].token };
};

test('a host gets the typical weather card for the venue, sized to the guests who are coming', async () => {
  const e = await event(), r = await call('POST', `/api/e/${e.id}/weather`, { token: e.key, body: {} });
  assert.equal(r.status, 200); assert.equal(r.forecast, false); assert.equal(r.place.name, 'Hall'); assert.equal(r.cold.headcount, 6); assert.equal(r.cold.outdoor, true);
  assert.ok(urls.every(u => u.includes('latitude=24.601') && u.includes('longitude=73.7')));
  assert.equal((await call('POST', `/api/e/${e.id}/weather`, { token: e.key, body: { outdoor: false } })).cold.figures.find(f => f.id === 'heaters').value, 0);
});

test('only the host key can ask for weather', async () => {
  const e = await event(), on = `/api/e/${e.id}/weather`, NO = 'This book doesn’t open with that link. Check you copied all of it.';
  assert.deepEqual(await call('POST', on, { token: 'a'.repeat(32), body: {} }), { status: 404, error: NO });
  assert.deepEqual(await call('POST', on, { token: e.guest, body: {} }), { status: 404, error: NO });
  assert.equal(urls.length, 0);
});

test('weather needs the venue marked on the map', async () => {
  const e = await event(false);
  assert.deepEqual(await call('POST', `/api/e/${e.id}/weather`, { token: e.key, body: {} }), { status: 400, error: 'Mark the venue on the map first.' });
});

test('outdoor must be true or false', async () => {
  const e = await event(), r = await call('POST', `/api/e/${e.id}/weather`, { token: e.key, body: { outdoor: 'yes' } });
  assert.equal(r.status, 400);
});

test('the card names its sources, including our own rule and the rainy-day threshold', async () => {
  const e = await event(), r = await call('POST', `/api/e/${e.id}/weather`, { token: e.key, body: {} });
  assert.ok(r.sources.length > 0); const names = r.sources.map(s => s.name);
  assert.ok(names.includes(RULE.name)); assert.ok(names.includes(RAINY_DAY.name));
});
