import { test } from 'node:test'; import assert from 'node:assert/strict';
import { readStatus, sourceUrl, statusLine, asksAboutStatus, workerAct, simulatedAct, tripStatusLine, INSTRUCTION, PUBLIC_PAGES } from '../../src/helpline/status-reader.js';

const NOW = Date.UTC(2026, 11, 19, 6, 0), fake = result => { const seen = []; const act = async r => { seen.push(r); if (result instanceof Error) throw result; return result; }; return { act, seen }; };

test('a train and a flight each map to one public page, and a bad number to none', () => {
  assert.equal(sourceUrl('train', '12957'), 'https://www.confirmtkt.com/train-running-status/12957');
  assert.equal(sourceUrl('flight', '6e201'), 'https://www.flightaware.com/live/flight/6E201');
  for (const [mode, number] of [['train', '12'], ['flight', 'x'], ['road', ''], ['bus', '123'], ['train', undefined]]) assert.equal(sourceUrl(mode, number), null);
  assert.ok(Object.values(PUBLIC_PAGES).every(f => new URL(f(f === PUBLIC_PAGES.train ? '12957' : '6E201')).protocol === 'https:'));
});

test('the reader returns status, delay, source, checked time, and asks Nova Act for public content only', async () => {
  const { act, seen } = fake({ status: 'delayed', delayMinutes: 50 });
  const r = await readStatus({ mode: 'train', number: '12957' }, { act, now: NOW });
  assert.deepEqual(r, { status: 'delayed', delay: 50, source: 'https://www.confirmtkt.com/train-running-status/12957', checkedAt: '2026-12-19T06:00:00.000Z' });
  assert.equal(seen.length, 1); assert.equal(seen[0].url, r.source); assert.match(seen[0].instruction, /Do not click sign-in/); assert.equal(seen[0].instruction, INSTRUCTION);
  assert.deepEqual(Object.keys(seen[0]).sort(), ['instruction', 'schema', 'url']);
});

test('odd answers from the page become unknown, never a guess', async () => {
  const r = await readStatus({ mode: 'flight', number: '6E201' }, { act: fake({ status: 'flying', delayMinutes: -5 }).act, now: NOW });
  assert.equal(r.status, 'unknown'); assert.equal(r.delay, null);
  assert.equal(await readStatus({ mode: 'road', number: '' }, { act: fake({}).act, now: NOW }), null);
});

test('simulated readings are labelled', async () => {
  const r = await readStatus({ mode: 'train', number: '12957' }, { act: simulatedAct('delayed'), now: NOW, simulated: true });
  assert.equal(r.simulated, true); assert.equal(r.delay, 45);
  assert.match(statusLine(r, 'train', '12957'), /simulated example/);
  assert.doesNotMatch(statusLine({ ...r, simulated: undefined }, 'train', '12957'), /simulated/);
});

test('the worker client posts the request and fails loudly on an error', async () => {
  const calls = [], ok = async (url, init) => { calls.push({ url, init }); return { ok: true, json: async () => ({ status: 'on-time', delayMinutes: 0 }) }; };
  const out = await workerAct({ url: 'https://worker.example/act', fetchFn: ok })({ url: 'u', instruction: 'i', schema: {} });
  assert.equal(out.status, 'on-time'); assert.equal(calls[0].init.method, 'POST'); assert.equal(JSON.parse(calls[0].init.body).url, 'u');
  await assert.rejects(workerAct({ url: 'x', fetchFn: async () => ({ ok: false, status: 502 }) })({}), /502/);
});

test('status questions are recognised in English and Hindi', () => {
  for (const q of ['Is my train late?', 'my flight is delayed?', 'क्या ट्रेन लेट है', 'is it running on time']) assert.ok(asksAboutStatus(q), q);
  for (const q of ['Is there parking?', 'What time is dinner?']) assert.ok(!asksAboutStatus(q), q);
});

test('a failing reader or no reader gives no line, so the helpline falls back to its facts', async () => {
  const trip = { mode: 'train', number: '12957' };
  assert.equal(await tripStatusLine(trip, NOW, { act: () => null, simulated: () => false }), null);
  assert.equal(await tripStatusLine(trip, NOW, { act: () => fake(new Error('down')).act, simulated: () => false }), null);
  assert.equal(await tripStatusLine({ mode: 'road', number: '' }, NOW, { act: () => fake({}).act, simulated: () => false }), null);
  assert.match(await tripStatusLine(trip, NOW, { act: () => fake({ status: 'cancelled' }).act, simulated: () => false }), /cancelled/);
});
