import { io as routeIo, driveSeconds, OFFSET } from './clash-route.js';
import { cityOf, connectionsBetween, SOURCE } from './clash-connections.js';

export const io = routeIo;
export { SOURCE };
export const DEFAULT_HOURS = 3, FIRST_GUESS_MINUTES = 30;
const MINUTE = 60000, FULL = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

const pad = n => String(n).padStart(2, '0');
const stamp = ms => { const d = new Date(ms); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`; };
const parse = v => (FULL.test(v || '') ? Date.parse(v + 'Z') : null);

function span(entry, hours) {
  const start = parse(entry.start);
  if (start === null) return null;
  const end = parse(entry.end);
  return { entry, start, end: end !== null && end > start ? end : start + hours * 60 * MINUTE };
}

const brief = ({ eventId = null, title, start, end, venue }) => ({ eventId, title, start, end: end || null, venue });
const sameVenue = (a, b) => (a.place?.placeId && a.place.placeId === b.place?.placeId) || (a.venue && a.venue === b.venue);

async function leaveBy(from, to, startMs, offset) {
  if (sameVenue(from, to)) return { leaveBy: stamp(startMs), travelMinutes: 0 };
  if (!Number.isFinite(from.place?.lat) || !Number.isFinite(to.place?.lat)) return { leaveBy: null, travelMinutes: null, reason: 'a venue has no place on the map' };
  const guess = await driveSeconds(from.place, to.place, stamp(startMs - FIRST_GUESS_MINUTES * MINUTE), offset);
  const seconds = await driveSeconds(from.place, to.place, stamp(startMs - Math.ceil(guess / 60) * MINUTE), offset);
  const travelMinutes = Math.ceil(seconds / 60);
  return { leaveBy: stamp(startMs - travelMinutes * MINUTE), travelMinutes };
}

export async function clashes(calendar, { now = Date.now(), offset = OFFSET, hours = DEFAULT_HOURS } = {}) {
  const spans = calendar.map(e => span(e, hours)).filter(Boolean).sort((a, b) => a.start - b.start || a.end - b.end);
  const found = [];
  for (let i = 0; i < spans.length; i++) {
    for (let j = i + 1; j < spans.length; j++) {
      const a = spans[i], b = spans[j];
      if (b.start >= a.end) break;
      if (Math.min(a.end, b.end) <= now) continue;
      const cityA = cityOf(a.entry), cityB = cityOf(b.entry);
      const clash = { first: brief(a.entry), second: brief(b.entry), overlapMinutes: Math.round((Math.min(a.end, b.end) - b.start) / MINUTE), city: null };
      if (cityA === cityB) found.push({ ...clash, city: cityA, ...(await leaveBy(a.entry, b.entry, b.start, offset)) });
      else found.push({ ...clash, cities: [cityA, cityB], connections: connectionsBetween(cityA, cityB, { after: a.start, before: b.start }), connectionsSource: SOURCE });
    }
  }
  return found;
}
