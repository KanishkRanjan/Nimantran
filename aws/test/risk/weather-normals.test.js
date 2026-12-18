import { test } from 'node:test';
import assert from 'node:assert/strict';
import { referenceDates, climate, nearestRank, span, MAX_DAYS } from '../../src/risk/weather-normals.js';

const NOW = Date.parse('2026-12-18T06:00:00Z');

test('typical weather uses the last ten years that are already in the archive', () => {
  const { dates, years } = referenceDates('2026-12-26', '2026-12-27', NOW);
  assert.deepEqual(years, { first: 2016, last: 2025, count: 10 });
  assert.equal(dates.length, 20);
  assert.deepEqual(dates.slice(0, 2), ['2016-12-26', '2016-12-27']);
  assert.deepEqual(dates.slice(-2), ['2025-12-26', '2025-12-27']);
});

test('dates the archive has not caught up on yet move the window a year back', () => {
  const { years } = referenceDates('2027-12-12', '2027-12-14', NOW);
  assert.deepEqual(years, { first: 2016, last: 2025, count: 10 });
  const later = referenceDates('2027-12-12', '2027-12-14', Date.parse('2027-01-01T00:00:00Z'));
  assert.deepEqual(later.years, { first: 2017, last: 2026, count: 10 });
});

test('a stay across the new year keeps each year together', () => {
  const { dates, years } = referenceDates('2026-12-30', '2027-01-02', NOW);
  assert.deepEqual(years, { first: 2016, last: 2025, count: 10 });
  assert.deepEqual(dates.slice(0, 4), ['2016-12-30', '2016-12-31', '2017-01-01', '2017-01-02']);
  assert.equal(dates.length, 40);
  assert.deepEqual(dates.slice(-4), ['2025-12-30', '2025-12-31', '2026-01-01', '2026-01-02']);
});

test('bad, backwards and overlong dates are refused', () => {
  assert.throws(() => span('2026-12-32', '2027-01-01'), { status: 400, message: /look like/ });
  assert.throws(() => span('26-12-01', '2026-12-02'), { status: 400 });
  assert.throws(() => span(undefined, '2026-12-02'), { status: 400 });
  assert.throws(() => span('2026-12-05', '2026-12-04'), { status: 400, message: /before/ });
  assert.throws(() => span('2026-12-01', '2026-12-15'), { status: 400, message: new RegExp(`${MAX_DAYS} days`) });
  assert.equal(span('2026-12-01', '2026-12-14').days, MAX_DAYS);
});

const daily = {
  time: ['2020-12-01', '2020-12-02', '2021-12-01', '2021-12-02'],
  temperature_2m_max: [20, 22, 18, 24],
  temperature_2m_min: [6, 4, 8, 2],
  precipitation_sum: [0, 2.5, 2.4, 10]
};

test('climate figures come from the daily history with known inputs', () => {
  assert.deepEqual(climate(daily, daily.time), { dayHigh: 21, nightLow: 5, coldNight: 2, rainyDays: 50, days: 4 });
});

test('climate figures round to one decimal', () => {
  const d = { time: ['a', 'b', 'c'], temperature_2m_max: [20, 20, 21], temperature_2m_min: [1.04, 1.05, 1.06], precipitation_sum: [0, 0, 0] };
  assert.deepEqual(climate(d, d.time), { dayHigh: 20.3, nightLow: 1.1, coldNight: 1, rainyDays: 0, days: 3 });
});

test('a missing day or value means no figures rather than a guess', () => {
  assert.equal(climate(daily, ['2020-12-01', '2019-12-01']), null);
  assert.equal(climate({ ...daily, temperature_2m_min: [6, null, 8, 2] }, daily.time), null);
  assert.equal(climate({ ...daily, precipitation_sum: undefined }, daily.time), null);
  assert.equal(climate(undefined, daily.time), null);
  assert.equal(climate(daily, []), null);
});

test('the cold night is the nearest-rank tenth percentile', () => {
  assert.equal(nearestRank([5, 1, 3], 0.1), 1);
  assert.equal(nearestRank([10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0], 0.1), 1);
  assert.equal(nearestRank(Array.from({ length: 20 }, (_, i) => i), 0.1), 1);
});
