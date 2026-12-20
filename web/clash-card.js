import { esc, count } from './common.js';

const hhmm = stamp => String(stamp || '').slice(11, 16);
const day = stamp => String(stamp || '').slice(0, 10);
const place = (title, venue) => `<strong>${esc(title)}</strong>${venue ? ` <span>${esc(venue)}</span>` : ''}`;

const connection = c => `<li>${esc(c.mode)} ${esc(c.name)} ${esc(c.number)}: departs ${esc(hhmm(c.departs))}, arrives ${esc(hhmm(c.arrives))}</li>`;

function advice(c) {
  if (c.leaveBy) return `<p class="clash-leave">Leave by ${esc(hhmm(c.leaveBy))}${c.travelMinutes ? ` (${esc(count(c.travelMinutes, 'minute'))} of travel)` : ''}</p>`;
  if (c.reason) return `<p class="clash-leave">${esc(c.reason)}</p>`;
  const list = c.connections || [];
  if (!list.length) return `<p class="clash-leave">No connection found between ${esc((c.cities || []).join(' and '))} in the time you have.</p>`;
  return `<p class="clash-leave">Connections (${esc(c.connectionsSource || 'demo routes data')})</p><ul>${list.map(connection).join('')}</ul>`;
}

const one = c => `<article class="clash"><p>${place(c.first.title, c.first.venue)} overlaps ${place(c.second.title, c.second.venue)} on ${esc(day(c.second.start))} by ${esc(count(c.overlapMinutes, 'minute'))}.</p>${advice(c)}</article>`;

export const clashCard = clashes => (clashes?.length ? clashes.map(one).join('') : '<p class="clash-none">No clashes.</p>');

const place1 = { lat: 24.6, lon: 73.6833, label: 'Neelkamal Lawns, Fatehpura Road, Udaipur 313001, India', placeId: 'demo-neelkamal' };
const place2 = { lat: 24.57, lon: 73.68, label: 'Lakeview Hall, Pichola Road, Udaipur 313001, India', placeId: 'demo-lakeview' };

export const DEMO_CALENDAR = [
  { title: 'Sangeet', start: '2026-12-27T18:00', end: '2026-12-27T23:00', venue: 'Neelkamal Lawns', place: place1 },
  { title: 'Reception', start: '2026-12-27T19:00', end: '2026-12-27T22:00', venue: 'Lakeview Hall', place: place2 },
  { title: 'Mehendi', start: '2026-12-28T11:00', end: '2026-12-28T14:00', venue: 'Gulmohar Vatika', place: { lat: 26.9, lon: 75.79, label: 'Gulmohar Vatika, Civil Lines, Jaipur 302006, India', placeId: 'demo-gulmohar' } }
];
