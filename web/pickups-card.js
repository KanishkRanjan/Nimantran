import { esc, count } from './common.js';

const PEOPLE = n => count(n, 'person').replace('persons', 'people');
const stamp = s => s ? esc(s.replace('T', ' ')) : 'time not given';
const clock = m => new Date(m * 60000).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true });
const drive = c => Number.isFinite(c.seconds) && Number.isFinite(c.metres) ? `, ${Math.round(c.seconds / 60)} min, ${(c.metres / 1000).toFixed(1)} km` : '';

const guestRow = (g, names) => `<li data-id="${esc(g.id)}"><b>${esc(names?.[g.id] ?? 'Guest')}</b> <small>${esc(g.mode || 'no travel yet')}, ${stamp(g.arr)}${g.drop ? ', ' + esc(g.drop) : ''}, ${g.cars.length ? 'car ' + g.cars.map(esc).join(', ') : 'no car yet'}</small></li>`;
const city = (d, names) => `<section class="pk-city"><h3>${esc(d.city ?? 'City not given')}</h3><p>${count(d.households, 'household')}, ${PEOPLE(d.people)}</p><ul>${d.guests.map(g => guestRow(g, names)).join('')}</ul></section>`;
const car = c => `<li data-car="${esc(c.no)}"><b>Car ${esc(c.no)}</b> from ${esc(c.from)}, pickup ${esc(clock(c.at))}, ${c.load} of 6 seats<small>Stops: ${c.stops.map(esc).join(' then ')}${drive(c)}${c.optimized === false ? '. Order not optimised' : ''}</small></li>`;

export function pickupsCard({ desk = [], cars = [], names = {} } = {}) {
  return `<div class="pk"><h2>Travel desk</h2>${desk.length ? desk.map(d => city(d, names)).join('') : '<p>No guests yet.</p>'}<h2>Cars</h2>${cars.length ? `<ul class="pk-cars">${cars.map(car).join('')}</ul>` : '<p>No cars needed yet.</p>'}</div>`;
}
