import { Problem } from '../../../src/wedding.js';

export const REFERENCE_YEARS = 10;
export const RAINY_DAY_MM = 2.5;
export const COLD_NIGHT_SHARE = 0.1;
export const MAX_DAYS = 14;
export const ARCHIVE_DELAY_DAYS = 7;
const DAY_MS = 86_400_000;

export const iso = t => new Date(t).toISOString().slice(0, 10);
const yearOf = t => new Date(t).getUTCFullYear();
const shift = (t, years) => { const d = new Date(t); return Date.UTC(d.getUTCFullYear() + years, d.getUTCMonth(), d.getUTCDate()); };

function day(text) {
  if (typeof text !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  const t = Date.parse(text + 'T00:00:00Z');
  return Number.isNaN(t) || iso(t) !== text ? null : t;
}

export function span(from, to) {
  const start = day(from), end = day(to);
  if (start === null || end === null) throw new Problem(400, 'Dates must look like 2026-12-24.');
  if (end < start) throw new Problem(400, 'The last date comes before the first.');
  const days = (end - start) / DAY_MS + 1;
  if (days > MAX_DAYS) throw new Problem(400, `Pick at most ${MAX_DAYS} days.`);
  return { start, days };
}

export function referenceDates(from, to, now) {
  const { start, days } = span(from, to), latest = now - ARCHIVE_DELAY_DAYS * DAY_MS;
  let back = 1;
  while (shift(start, -back) + (days - 1) * DAY_MS > latest) back++;
  const starts = Array.from({ length: REFERENCE_YEARS }, (_, i) => shift(start, -(back + REFERENCE_YEARS - 1 - i)));
  return {
    dates: starts.flatMap(s => Array.from({ length: days }, (_, i) => iso(s + i * DAY_MS))),
    years: { first: yearOf(starts[0]), last: yearOf(starts.at(-1)), count: REFERENCE_YEARS }
  };
}

const mean = xs => xs.reduce((a, b) => a + b, 0) / xs.length;
const tenth = x => Math.round(x * 10) / 10;
export const nearestRank = (xs, share) => [...xs].sort((a, b) => a - b)[Math.max(0, Math.ceil(share * xs.length) - 1)];

export function climate(daily, dates) {
  const at = new Map((daily?.time || []).map((t, i) => [t, i]));
  const rows = dates.map(d => at.get(d));
  if (!rows.length || rows.some(i => i === undefined)) return null;
  const column = key => rows.map(i => daily[key]?.[i]);
  const highs = column('temperature_2m_max'), lows = column('temperature_2m_min'), rain = column('precipitation_sum');
  if ([...highs, ...lows, ...rain].some(v => !Number.isFinite(v))) return null;
  return {
    dayHigh: tenth(mean(highs)),
    nightLow: tenth(mean(lows)),
    coldNight: tenth(nearestRank(lows, COLD_NIGHT_SHARE)),
    rainyDays: Math.round(100 * rain.filter(r => r >= RAINY_DAY_MM).length / rain.length),
    days: rows.length
  };
}
