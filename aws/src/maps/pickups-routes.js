import { Problem, hash, mins } from '../../../src/event.js';
import { read } from '../store.js';
import { listPlaces, positions } from './places.js';
import { groupPickups, travelDesk, VENUE } from './pickups.js';

const NO_EVENT = 'This book doesn’t open with that link. Check you copied all of it.';
const INCOMPLETE = 'This link is incomplete. Copy all of it and try again.', TOKEN = /^[a-z2-9]{20,32}$/;
export const PICKUPS_PER_MINUTE = 12;
const at = (side, rest) => new RegExp(`^/api/${side}/([a-z2-9]{12})/${rest}$`);

const checked = token => { if (typeof token !== 'string' || !TOKEN.test(token)) throw new Problem(404, INCOMPLETE); return token; };
async function asHost(eventId, token) {
  const keyHash = await hash(checked(token));
  await read(eventId, b => { if (b.meta.keyHash !== keyHash) throw new Problem(404, NO_EVENT); }, { missing: NO_EVENT });
}

const waiting = g => g.rsvp === 'yes' && !g.arrived && g.trip?.arr && g.trip.drop;
const arrival = g => ({ id: g.id, size: g.size, arr: mins(g.trip.arr), drop: g.trip.drop });

async function pickups(eventId) {
  const guests = (await read(eventId, b => b.hostView().guests, { missing: NO_EVENT })), places = await listPlaces(eventId);
  const gate = places.find(p => p.kind === 'gate' && p.main) || places.find(p => p.kind === 'gate'), known = positions(places);
  if (gate) known[VENUE] = [gate.lng, gate.lat];
  const cars = await groupPickups(guests.filter(waiting).map(arrival), { places: known });
  return { cars, desk: travelDesk(guests, cars) };
}

export const routes = [
  { method: 'GET', path: at('e', 'pickups'), limit: ['pickups', PICKUPS_PER_MINUTE], run: async ({ params: [id], token }) => { await asHost(id, token); return pickups(id); } }
];
