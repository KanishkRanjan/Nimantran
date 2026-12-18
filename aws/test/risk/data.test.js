import test from 'node:test';
import assert from 'node:assert/strict';
import { io as dataIo, loadData, BUNDLED, KEYS } from '../../src/risk/data.js';
import { io as loadIo, loadHistory, TABLES } from '../../src/risk/load.js';
import { routes, leg as cleanLeg, MAX_LEGS } from '../../src/risk/routes.js';
import { countDays, buildClimate, climateUrl, HEAVY_RAIN_MM } from '../../src/risk/history/build.js';
import { DEMO_ROUTES } from '../../src/risk/demo.js';
import { NOW, fakeFetch, fakeS3, alerts, alert } from './fakes.js';

test('every history table names its source and the date it was read', () => {
  for (const t of [BUNDLED.climate, BUNDLED.airlines]) { assert.match(t.url, /^https:\/\//); assert.match(t.checked, /^\d{4}-\d\d-\d\d$/); }
  for (const [month, row] of Object.entries(BUNDLED.airlines.months)) { assert.match(row.url, /^https:\/\//, month); assert.ok(row.name, month); }
  assert.match(BUNDLED.climate.rules.heavyRainSource, /imd/); assert.match(BUNDLED.climate.rules.coldSource, /imd/);
});

test('without a bucket, the bundled tables are used and live inputs stay missing', async () => {
  dataIo.bucket = () => undefined;
  const d = await loadData();
  assert.equal(d.climate, BUNDLED.climate); assert.equal(d.alerts, null); assert.equal(d.notices, null);
});

test('with a bucket, S3 tables replace the bundled ones and absent keys stay as they were', async () => {
  const s3 = fakeS3({ [`b/${KEYS.alerts}`]: JSON.stringify(alerts(alert())) });
  Object.assign(dataIo, { bucket: () => 'b', get: s3.get });
  const d = await loadData({ news: [] });
  assert.equal(d.alerts.items.length, 1); assert.equal(d.airlines, BUNDLED.airlines); assert.deepEqual(d.news, []);
});

test('the loader uploads each history table with its source and date', async () => {
  const s3 = fakeS3(); loadIo.put = s3.put;
  const done = await loadHistory('b');
  assert.deepEqual(s3.puts.map(p => p.key), TABLES.map(t => KEYS[t]));
  assert.deepEqual(s3.puts[0].meta, { source: BUNDLED.climate.url, checked: BUNDLED.climate.checked });
  assert.equal(done.length, 2);
});

test('the loader refuses a table with no source, and a missing bucket', async () => {
  const read = loadIo.read; loadIo.read = async () => '{"places":{}}';
  await assert.rejects(loadHistory('b'), /no source or date/);
  loadIo.read = read;
  await assert.rejects(loadHistory(''), /RISK_BUCKET/);
});

test('the score route ranks a list of legs, or scores one', async () => {
  dataIo.bucket = () => undefined;
  const { ranked } = await routes['POST /api/risk/score']({ legs: DEMO_ROUTES }, { now: NOW });
  assert.deepEqual(ranked.map(o => o.id), ['r4', 'r2', 'r3', 'r1']);
  const one = await routes['POST /api/risk/score']({ leg: DEMO_ROUTES[0] }, { now: NOW });
  assert.equal(one.band, 'high');
});

test('the score route refuses bad legs with a plain message', async () => {
  const run = body => routes['POST /api/risk/score'](body, { now: NOW });
  await assert.rejects(run({ leg: { mode: 'boat', dep: '2026-12-26T06:00' } }), { status: 400, message: /mode/ });
  await assert.rejects(run({ leg: { mode: 'road', dep: 'tomorrow' } }), { status: 400, message: /Times/ });
  await assert.rejects(run({ legs: [] }), { status: 400 });
  await assert.rejects(run({ legs: Array(MAX_LEGS + 1).fill(DEMO_ROUTES[3]) }), { status: 400 });
  assert.equal(cleanLeg({ ...DEMO_ROUTES[3], label: 'x'.repeat(500) }).label.length, 60);
});

test('climate counts use IMD heavy rain, our snow mark and the cold mark for plains or hills', () => {
  const daily = { time: ['2020-12-01', '2020-12-02', '2021-01-01'], precipitation_sum: [HEAVY_RAIN_MM, 64.4, 0], snowfall_sum: [0, 1, 0.5], temperature_2m_min: [4, 0.5, null] };
  assert.deepEqual(countDays(daily, 'plain'), { 12: { days: 2, heavyRain: 1, snow: 1, cold: 2 }, 1: { days: 1, heavyRain: 0, snow: 0, cold: 0 } });
  assert.equal(countDays(daily, 'hill')[12].cold, 0);
});

test('the climate builder asks Open-Meteo once per place and waits when told to slow down', async () => {
  const place = { name: 'Testpur', lat: 1, lon: 2, terrain: 'plain' }, daily = { time: ['2020-12-01'], precipitation_sum: [70], snowfall_sum: [0], temperature_2m_min: [10] };
  const fetch = fakeFetch((url, n) => n === 1 ? { status: 429, body: '' } : { body: { daily } }), waits = [];
  const t = await buildClimate({ fetch, sleep: async ms => waits.push(ms), from: '2020-12-01', to: '2020-12-01', checked: '2026-12-18', places: [place] });
  assert.deepEqual(fetch.calls, [climateUrl(place, '2020-12-01', '2020-12-01'), climateUrl(place, '2020-12-01', '2020-12-01')]);
  assert.equal(waits.length, 1); assert.deepEqual(t.places.Testpur[12], { days: 1, heavyRain: 1, snow: 0, cold: 0 });
  await assert.rejects(buildClimate({ fetch: fakeFetch({}), from: 'a', to: 'b', checked: 'c', places: [place] }), /404/);
});
