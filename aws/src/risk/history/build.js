import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { PLACES } from '../places.js';

export const ARCHIVE = 'https://archive-api.open-meteo.com/v1/archive';
export const DOCS = 'https://open-meteo.com/en/docs/historical-weather-api';
export const GLOSSARY = 'https://imdpune.gov.in/Reports/glossary.pdf';
export const COLD_FAQ = 'https://internal.imd.gov.in/section/nhac/dynamic/faq.pdf';
export const HEAVY_RAIN_MM = 64.5, SNOW_CM = 1, COLD_MAX_C = { plain: 4, hill: 0 };

export const climateUrl = (p, from, to) => `${ARCHIVE}?latitude=${p.lat}&longitude=${p.lon}&start_date=${from}&end_date=${to}&daily=precipitation_sum,snowfall_sum,temperature_2m_min&timezone=Asia%2FKolkata`;

export function countDays(daily, terrain) {
  const months = {};
  daily.time.forEach((day, i) => {
    const m = months[Number(day.slice(5, 7))] ||= { days: 0, heavyRain: 0, snow: 0, cold: 0 };
    m.days++;
    if (daily.precipitation_sum[i] >= HEAVY_RAIN_MM) m.heavyRain++;
    if (daily.snowfall_sum[i] >= SNOW_CM) m.snow++;
    if (daily.temperature_2m_min[i] !== null && daily.temperature_2m_min[i] <= COLD_MAX_C[terrain]) m.cold++;
  });
  return months;
}

export const TRIES = 4, PAUSE_MS = 65000;

async function polite(fetch, sleep, url) {
  for (let tries = 1; ; tries++) {
    const res = await fetch(url);
    if (res.status !== 429 || tries >= TRIES) return res;
    await sleep(PAUSE_MS);
  }
}

export async function buildClimate({ fetch, sleep = async () => {}, from, to, checked, places = PLACES }) {
  const out = {};
  for (const p of places) {
    const res = await polite(fetch, sleep, climateUrl(p, from, to));
    if (!res.ok) throw new Error(`Open-Meteo said ${res.status} for ${p.name}`);
    out[p.name] = countDays((await res.json()).daily, p.terrain);
  }
  return {
    name: 'Open-Meteo historical weather (ERA5 reanalysis), counted by Nimantran', url: DOCS, checked, from, to,
    rules: { heavyRainMm: HEAVY_RAIN_MM, heavyRainSource: GLOSSARY, snowCm: SNOW_CM, coldMaxC: COLD_MAX_C, coldSource: COLD_FAQ },
    places: out
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [from = '2016-01-01', to = '2025-12-31'] = process.argv.slice(2), checked = new Date().toISOString().slice(0, 10);
  const table = await buildClimate({ fetch, sleep: ms => new Promise(r => setTimeout(r, ms)), from, to, checked });
  await writeFile(new URL('./climate.json', import.meta.url), JSON.stringify(table, null, 1) + '\n');
}
