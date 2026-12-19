import { test } from 'node:test'; import assert from 'node:assert/strict';
import { pickupsCard } from '../web/pickups-card.js';
import { weatherCardHtml } from '../web/weather-card.js';

const desk = [
  { city: 'Agra', households: 2, people: 5, guests: [{ id: 'a', size: 2, mode: 'train', arr: '2026-12-26T10:00', drop: 'Agra Cantt', cars: [1, 2] }, { id: 'b', size: 3, mode: null, arr: null, drop: null, cars: [] }] },
  { city: null, households: 1, people: 1, guests: [{ id: 'c', size: 1, mode: 'road', arr: '2026-12-26T11:00', drop: 'Gate', cars: [] }] }
];
const cars = [{ no: 1, from: 'Agra Cantt', at: Date.parse('2026-12-26T10:00:00+05:30') / 60000, load: 4, who: [], stops: ['Hotel D', 'venue'], optimized: true, metres: 12000, seconds: 1800 }, { no: 2, from: 'Airport B', at: Date.parse('2026-12-26T12:00:00+05:30') / 60000, load: 2, who: [], stops: ['venue'], optimized: false }];

test('the travel desk lists each city with its households, people, guests and cars', () => {
  const html = pickupsCard({ desk, cars, names: { a: 'Asha <b>', b: 'Bala' } });
  assert.match(html, /Agra<\/h3><p>2 households, 5 people/); assert.match(html, /Asha &lt;b&gt;/); assert.doesNotMatch(html, /Asha <b>/);
  assert.match(html, /car 1, 2/); assert.match(html, /no car yet/); assert.match(html, /City not given/);
  assert.match(html, /Car 1<\/b> from Agra Cantt, pickup 26 Dec, 10:00 am, 4 of 6 seats/); assert.match(html, /Hotel D then venue, 30 min, 12\.0 km/);
});

test('a car whose order was not optimised says so', () => {
  const html = pickupsCard({ desk: [], cars });
  assert.equal(html.match(/Order not optimised/g).length, 1); assert.match(html, /No guests yet/);
});

test('an empty desk and no cars still render', () => {
  assert.match(pickupsCard({}), /No cars needed yet/);
});

const card = {
  notice: 'Typical weather for these dates in 2016–2025. Not a forecast.', place: { name: 'Hall <x>' }, dates: { from: '2026-12-26', to: '2026-12-27' },
  figures: [{ label: 'Typical day high', value: 17.2, unit: '°C', source: { name: 'Open-Meteo', url: 'https://open-meteo.com/' } }],
  packing: { text: 'Bring a warm jacket.', source: { name: 'Rule' } },
  cold: { headcount: 120, outdoor: true, figures: [{ label: 'Blankets', value: 264, unit: 'blankets', source: { name: 'Rule' } }, { label: 'Heaters', value: 12, unit: 'heaters', source: { name: 'Rule' } }] },
  sources: [{ name: 'Open-Meteo', url: 'https://open-meteo.com/', checked: '2026-12-18' }, { name: 'IMD "glossary"', url: 'https://imdpune.gov.in/Reports/glossary.pdf', checked: '2026-12-18' }]
};

test('the weather card says it is not a forecast and lists figures, plan and sources', () => {
  const html = weatherCardHtml(card);
  assert.match(html, /Not a forecast\./); assert.match(html, /Typical day high<\/b><span>17\.2 °C<\/span><small>Open-Meteo/); assert.match(html, /Bring a warm jacket\./);
  assert.match(html, /For 120 people, outdoor evening/); assert.match(html, /264 blankets/); assert.match(html, /href="https:\/\/imdpune\.gov\.in\/Reports\/glossary\.pdf"/);
  assert.match(html, /Hall &lt;x&gt;/); assert.match(html, /IMD &quot;glossary&quot;/);
});

test('an indoor plan says indoors', () => {
  assert.match(weatherCardHtml({ ...card, cold: { ...card.cold, outdoor: false } }), /indoors/);
});

test('the weather slot keeps the last result so a redraw can put it back', async () => {
  const { weatherSlot } = await import('../web/weather-card.js');
  const card = { notice: 'n', place: { name: 'Agra' }, dates: { from: '2026-12-26', to: '2026-12-27' }, figures: [], packing: { text: 'Warm layers', source: { name: 'IMD' } }, cold: { headcount: 40, outdoor: true, figures: [] }, sources: [] };
  assert.match(weatherSlot(card), /^<div id="weatherslot"><div class="wx">.*Warm layers/);
  assert.equal(weatherSlot(null), '<div id="weatherslot"></div>');
});
