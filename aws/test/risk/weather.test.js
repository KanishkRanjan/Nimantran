import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { io, weatherCard, archiveUrl, RULE, RAINY_DAY } from '../../src/risk/weather.js';
import { STORED } from '../../src/risk/weather-stored.js';

const NOW = Date.parse('2026-12-18T06:00:00Z');
const NEAR_AMRITSAR = { name: 'Lawn venue', latitude: 31.62, longitude: 74.88 };
const FAR_AWAY = { name: 'Hill venue', latitude: 30.1, longitude: 79.0 };
const base = { eventId: 'ev-demo-1', venue: NEAR_AMRITSAR, from: '2026-12-26', to: '2026-12-27', headcount: 120 };
const calls = [];

function history(start, end) {
  const time = [];
  for (let t = Date.parse(start); t <= Date.parse(end); t += 86_400_000) time.push(new Date(t).toISOString().slice(0, 10));
  return { daily: { time, temperature_2m_max: time.map(() => 16), temperature_2m_min: time.map(t => t.endsWith('27') ? 1 : 7), precipitation_sum: time.map(() => 0) } };
}
const answer = body => async url => { calls.push(url); return { ok: true, json: async () => body ?? history(...url.match(/start_date=([\d-]+)&end_date=([\d-]+)/).slice(1)) }; };

beforeEach(() => {
  calls.length = 0;
  io.now = () => NOW;
  io.stored = STORED;
  io.fetch = async url => { calls.push(url); throw new Error('no network in tests'); };
});

const allFigures = card => [...card.figures, ...card.cold.figures];
const isSource = s => typeof s?.name === 'string' && s.name.length > 0 && typeof s.url === 'string' && s.url.length > 0 && /^\d{4}-\d{2}-\d{2}$/.test(s.checked);

test('the card shows climate figures with their source', async () => {
  const card = await weatherCard(base);
  assert.equal(calls.length, 0);
  assert.deepEqual(card.figures.map(f => f.id), ['dayHigh', 'nightLow', 'coldNight', 'rainyDays']);
  for (const f of allFigures(card)) {
    assert.ok(Number.isFinite(f.value), f.id);
    assert.ok(isSource(f.source), `${f.id} has no source`);
    assert.ok(card.sources.includes(f.source), `${f.id} source missing from the list`);
  }
  assert.ok(isSource(card.packing.source));
  assert.ok(card.sources.every(isSource));
  assert.match(card.figures[0].source.url, /^https:\/\/archive-api\.open-meteo\.com\/v1\/archive\?latitude=31\.634/);
  assert.equal(card.figures.find(f => f.id === 'rainyDays').definition, RAINY_DAY);
});

test('the card says it is typical weather, not a forecast', async () => {
  const card = await weatherCard(base);
  assert.equal(card.forecast, false);
  assert.equal(card.kind, 'typical-weather');
  assert.equal(card.notice, 'Typical weather for these dates in 2016–2025. Not a forecast.');
  assert.deepEqual(card.years, { first: 2016, last: 2025, count: 10 });
});

test('a venue near a stored city uses that city and says so', async () => {
  const card = await weatherCard(base);
  assert.equal(card.eventId, 'ev-demo-1');
  assert.deepEqual(card.place, { name: 'Lawn venue', basis: { name: 'Amritsar', latitude: 31.634, longitude: 74.872, stored: true } });
  const { name, ...unnamed } = NEAR_AMRITSAR;
  assert.equal((await weatherCard({ ...base, venue: unnamed })).place.name, 'Amritsar');
});

test('heaters and blankets follow the cold night and the headcount, with our rule as the source', async () => {
  const card = await weatherCard(base);
  const cold = card.figures.find(f => f.id === 'coldNight').value;
  assert.ok(cold < 5);
  const [b, h] = card.cold.figures;
  assert.deepEqual([b.id, b.value, b.source, b.from], ['blankets', 264, RULE, ['coldNight']]);
  assert.deepEqual([h.id, h.value, h.source], ['heaters', 12, RULE]);
  const indoors = await weatherCard({ ...base, outdoor: false });
  assert.equal(indoors.cold.figures[1].value, 0);
  assert.match(indoors.cold.figures[1].label, /indoors/);
  assert.match(card.packing.text, new RegExp(`${cold}°C`));
});

test('a venue far from stored cities fetches ten years from Open-Meteo, dated today', async () => {
  io.fetch = answer();
  const card = await weatherCard({ ...base, venue: FAR_AWAY });
  assert.deepEqual(calls, [archiveUrl(30.1, 79, '2016-12-26', '2025-12-27')]);
  assert.match(calls[0], /daily=temperature_2m_max,temperature_2m_min,precipitation_sum&timezone=auto$/);
  assert.deepEqual(card.figures.map(f => f.value), [16, 4, 1, 0]);
  assert.deepEqual(card.figures[0].source, { name: card.sources[0].name, url: calls[0], checked: '2026-12-18' });
  assert.equal(card.place.basis.stored, false);
});

test('dates the stored files do not cover are fetched too', async () => {
  io.fetch = answer();
  await weatherCard({ ...base, from: '2026-11-28', to: '2026-12-01' });
  assert.equal(calls.length, 1);
});

test('when the archive fails, the card is refused instead of guessed', async () => {
  const far = { ...base, venue: FAR_AWAY };
  await assert.rejects(weatherCard(far), { status: 502, message: /isn’t available/ });
  io.fetch = async () => ({ ok: false, status: 429, json: async () => ({}) });
  await assert.rejects(weatherCard(far), { status: 502 });
  io.fetch = answer({ daily: { time: [] } });
  await assert.rejects(weatherCard(far), { status: 502 });
  io.fetch = answer({ error: true, reason: 'bad' });
  await assert.rejects(weatherCard(far), { status: 502 });
});

test('bad input is refused before any lookup', async () => {
  io.fetch = answer();
  const bad = [
    [{ eventId: 'has space' }, /event id/],
    [{ eventId: undefined }, /event id/],
    [{ venue: undefined }, /latitude/],
    [{ venue: { latitude: 91, longitude: 0 } }, /latitude/],
    [{ venue: { latitude: 0, longitude: '77' } }, /latitude/],
    [{ venue: { ...NEAR_AMRITSAR, name: ' ' } }, /name/],
    [{ venue: { ...NEAR_AMRITSAR, name: 'x'.repeat(81) } }, /name/],
    [{ headcount: -1 }, /Headcount/],
    [{ headcount: 2.5 }, /Headcount/],
    [{ headcount: 5001 }, /Headcount/],
    [{ outdoor: 'yes' }, /outdoors/],
    [{ from: '2026-12-28' }, /before/]
  ];
  for (const [change, message] of bad) await assert.rejects(weatherCard({ ...base, ...change }), { status: 400, message }, JSON.stringify(change));
  assert.equal(calls.length, 0);
});
