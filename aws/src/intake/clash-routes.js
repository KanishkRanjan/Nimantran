import { Problem } from '../../../src/event.js';
import { read } from '../store.js';
import { clashes } from './clash.js';

const NO_GUEST = 'This link doesn’t work. Ask the family for a new one.', INCOMPLETE = 'This link is incomplete. Copy all of it and try again.', TOKEN = /^[a-z2-9]{20,32}$/;
export const CLASHES_PER_MINUTE = 10, MAX_ENTRIES = 50, MAX_TEXT = 200;
export const ROUTE_DOWN = 'Travel times are not available right now. Try again in a minute.';
const WHEN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

const checked = token => { if (typeof token !== 'string' || !TOKEN.test(token)) throw new Problem(404, INCOMPLETE); return token; };
const asGuest = (eventId, token) => read(eventId, b => b.byToken(checked(token)).id, { missing: NO_GUEST });

const text = (v, name, n, { required = false } = {}) => {
  if (v === undefined || v === null || v === '') { if (required) throw new Problem(400, `Entry ${n}: add a ${name}.`); return undefined; }
  if (typeof v !== 'string' || v.length > MAX_TEXT) throw new Problem(400, `Entry ${n}: the ${name} must be text of at most ${MAX_TEXT} letters.`);
  return v;
};
const when = (v, name, n, required) => {
  if (!required && (v === undefined || v === null || v === '')) return undefined;
  if (typeof v !== 'string' || !WHEN.test(v) || Number.isNaN(Date.parse(v + 'Z'))) throw new Problem(400, `Entry ${n}: the ${name} time must look like 2026-12-27T18:00.`);
  return v;
};
const placeOf = (p, n) => {
  if (p === undefined || p === null) return undefined;
  const ok = p && typeof p === 'object' && Number.isFinite(p.lat) && Number.isFinite(p.lon) && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180;
  if (!ok) throw new Problem(400, `Entry ${n}: the place needs a latitude and a longitude.`);
  return { lat: p.lat, lon: p.lon, label: text(p.label, 'place name', n), placeId: text(p.placeId, 'place id', n) };
};
const clean = (e, i) => {
  const n = i + 1;
  if (!e || typeof e !== 'object' || Array.isArray(e)) throw new Problem(400, `Entry ${n}: send a title and a start time.`);
  return { title: text(e.title, 'title', n, { required: true }), start: when(e.start, 'start', n, true), end: when(e.end, 'end', n, false), venue: text(e.venue, 'venue', n), place: placeOf(e.place, n), eventId: text(e.eventId, 'event id', n) };
};
const calendarOf = body => {
  const list = body?.calendar;
  if (!Array.isArray(list)) throw new Problem(400, 'Send your calendar as a list of events.');
  if (list.length > MAX_ENTRIES) throw new Problem(400, `Send at most ${MAX_ENTRIES} events at a time.`);
  return list.map(clean);
};

async function find(calendar) {
  try { return await clashes(calendar); } catch {
    const spoken = await clashes(calendar.map(({ place, ...rest }) => ({ ...rest, place: place && { label: place.label, placeId: place.placeId } })));
    return spoken.map(c => ({ ...c, ...(c.city && { leaveBy: null, travelMinutes: null, reason: ROUTE_DOWN }) }));
  }
}

export const routes = [
  {
    method: 'POST', path: /^\/api\/g\/([a-z2-9]{12})\/clashes$/, limit: ['clashes', CLASHES_PER_MINUTE],
    run: async ({ params: [id], token, body }) => { await asGuest(id, token); return { clashes: await find(calendarOf(body)) }; }
  }
];
