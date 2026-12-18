import { Problem } from '../../../src/wedding.js';
import { referenceDates, climate, iso, RAINY_DAY_MM } from './weather-normals.js';
import { blankets, heaters, packing } from './weather-plan.js';
import { STORED } from './weather-stored.js';

export const io = { fetch: (...args) => globalThis.fetch(...args), now: () => Date.now(), stored: STORED };

export const NEAR_KM = 25;
export const MAX_HEADCOUNT = 5000;
const EARTH_KM = 6371;
const ARCHIVE = 'https://archive-api.open-meteo.com/v1/archive';
const DAILY = 'temperature_2m_max,temperature_2m_min,precipitation_sum';
const OPEN_METEO = 'Open-Meteo Historical Weather API (ERA5 and ECMWF IFS reanalysis), CC BY 4.0';
const UNAVAILABLE = 'Past weather for this place isn’t available right now. Try again later.';

export const RULE = { name: 'Nimantran planning rule (our own, not an official standard)', url: 'aws/src/risk/WEATHER.md#cold-night-plan', checked: '2026-12-18' };
export const RAINY_DAY = { name: `India Meteorological Department glossary: a rainy day has ${RAINY_DAY_MM} mm of rain or more`, url: 'https://imdpune.gov.in/Reports/glossary.pdf', checked: '2026-12-18' };

const radians = d => d * Math.PI / 180;
export function km(a, b) {
  const dLat = radians(b.latitude - a.latitude), dLon = radians(b.longitude - a.longitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(radians(a.latitude)) * Math.cos(radians(b.latitude)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_KM * Math.asin(Math.sqrt(h));
}

export const archiveUrl = (latitude, longitude, start, end) =>
  `${ARCHIVE}?latitude=${latitude}&longitude=${longitude}&start_date=${start}&end_date=${end}&daily=${DAILY}&timezone=auto`;

function check({ eventId, venue, headcount, outdoor }) {
  if (typeof eventId !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(eventId)) throw new Problem(400, 'This event id isn’t valid.');
  const { latitude, longitude, name } = venue || {};
  if (!Number.isFinite(latitude) || Math.abs(latitude) > 90 || !Number.isFinite(longitude) || Math.abs(longitude) > 180) throw new Problem(400, 'The venue needs a latitude and longitude.');
  if (name !== undefined && (typeof name !== 'string' || !name.trim() || name.length > 80)) throw new Problem(400, 'The venue name must be 1 to 80 characters.');
  if (!Number.isInteger(headcount) || headcount < 0 || headcount > MAX_HEADCOUNT) throw new Problem(400, `Headcount must be a whole number from 0 to ${MAX_HEADCOUNT}.`);
  if (typeof outdoor !== 'boolean') throw new Problem(400, 'Say whether the evening is outdoors.');
}

async function fetchHistory(venue, dates) {
  const url = archiveUrl(venue.latitude, venue.longitude, dates[0], dates.at(-1));
  let body;
  try {
    const res = await io.fetch(url);
    if (!res.ok) throw new Error(`status ${res.status}`);
    body = await res.json();
  } catch { throw new Problem(502, UNAVAILABLE); }
  const stats = climate(body?.daily, dates);
  if (!stats) throw new Problem(502, UNAVAILABLE);
  return { stats, basis: { name: venue.name, latitude: venue.latitude, longitude: venue.longitude, stored: false }, source: { name: OPEN_METEO, url, checked: iso(io.now()) } };
}

async function history(venue, dates) {
  const near = io.stored.find(s => km(s, venue) <= NEAR_KM);
  const stats = near && climate(near.daily, dates);
  if (stats) return { stats, basis: { name: near.name, latitude: near.latitude, longitude: near.longitude, stored: true }, source: near.source };
  return fetchHistory(venue, dates);
}

export async function weatherCard({ eventId, venue, from, to, headcount, outdoor = true }) {
  check({ eventId, venue, headcount, outdoor });
  const ref = referenceDates(from, to, io.now());
  const { stats, basis, source } = await history(venue, ref.dates);
  const figure = (id, label, value, unit, more = {}) => ({ id, label, value, unit, source, ...more });
  const planned = (id, label, value, unit) => ({ id, label, value, unit, source: RULE, from: ['coldNight'] });
  return {
    eventId,
    kind: 'typical-weather',
    forecast: false,
    notice: `Typical weather for these dates in ${ref.years.first}–${ref.years.last}. Not a forecast.`,
    place: { name: venue.name ?? basis.name, basis },
    dates: { from, to },
    years: ref.years,
    figures: [
      figure('dayHigh', 'Typical day high', stats.dayHigh, '°C'),
      figure('nightLow', 'Typical night low', stats.nightLow, '°C'),
      figure('coldNight', 'Cold night: 1 night in 10 is this cold or colder', stats.coldNight, '°C'),
      figure('rainyDays', `Days with ${RAINY_DAY_MM} mm of rain or more`, stats.rainyDays, '%', { definition: RAINY_DAY })
    ],
    packing: { text: packing(stats), source: RULE, from: ['dayHigh', 'coldNight', 'rainyDays'] },
    cold: {
      headcount,
      outdoor,
      figures: [
        planned('blankets', 'Blankets to arrange', blankets(headcount, stats.coldNight), 'blankets'),
        planned('heaters', outdoor ? 'Outdoor heaters' : 'Outdoor heaters (the evening is indoors)', heaters(headcount, stats.coldNight, outdoor), 'heaters')
      ]
    },
    sources: [source, RAINY_DAY, RULE]
  };
}
