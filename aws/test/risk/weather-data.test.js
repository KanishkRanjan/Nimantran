import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STORED } from '../../src/risk/weather-stored.js';
import { climate, referenceDates } from '../../src/risk/weather-normals.js';

const KEYS = ['temperature_2m_max', 'temperature_2m_min', 'precipitation_sum'];

test('every stored city names its source, the link it was read from and the date read', () => {
  assert.deepEqual(STORED.map(s => s.place), ['amritsar', 'delhi', 'jaipur', 'lucknow']);
  for (const s of STORED) {
    assert.match(s.source.name, /Open-Meteo/);
    assert.ok(s.source.url.startsWith('https://archive-api.open-meteo.com/v1/archive?'));
    assert.ok(s.source.url.includes(`latitude=${s.latitude}&longitude=${s.longitude}`));
    assert.equal(s.source.checked, '2026-12-18');
  }
});

test('every stored city holds all 31 December days for 2016 to 2025, all numbers', () => {
  for (const s of STORED) {
    assert.equal(s.daily.time.length, 310, s.place);
    assert.ok(s.daily.time.every(t => /^20(1[6-9]|2[0-5])-12-\d{2}$/.test(t)), s.place);
    for (const k of KEYS) assert.ok(s.daily[k].length === 310 && s.daily[k].every(Number.isFinite), `${s.place} ${k}`);
  }
});

test('stored December figures are winter-like for the north Indian demo cities', () => {
  const { dates } = referenceDates('2026-12-20', '2026-12-26', Date.parse('2026-12-18T00:00:00Z'));
  for (const s of STORED) {
    const c = climate(s.daily, dates);
    assert.ok(c.nightLow > -5 && c.nightLow < 15, `${s.place} ${c.nightLow}`);
    assert.ok(c.dayHigh > 10 && c.dayHigh < 30, `${s.place} ${c.dayHigh}`);
    assert.ok(c.coldNight <= c.nightLow && c.nightLow < c.dayHigh, s.place);
  }
});
