import { Problem, hash } from '../../../src/event.js';
import { read } from '../store.js';
import { listPlaces } from '../maps/places.js';
import { weatherCard } from './weather.js';

const NO_EVENT = 'This book doesn’t open with that link. Check you copied all of it.';
const INCOMPLETE = 'This link is incomplete. Copy all of it and try again.', TOKEN = /^[a-z2-9]{20,32}$/;
export const WEATHER_PER_MINUTE = 6;
const at = (side, rest) => new RegExp(`^/api/${side}/([a-z2-9]{12})/${rest}$`);

const checked = token => { if (typeof token !== 'string' || !TOKEN.test(token)) throw new Problem(404, INCOMPLETE); return token; };
async function asHost(eventId, token) {
  const keyHash = await hash(checked(token));
  await read(eventId, b => { if (b.meta.keyHash !== keyHash) throw new Problem(404, NO_EVENT); }, { missing: NO_EVENT });
}

const day = s => s.slice(0, 10);
const inputs = b => {
  const starts = b.meta.sessions.map(s => s.start).sort(), yes = b.guests().filter(g => g.rsvp === 'yes'), counted = yes.length ? yes : b.guests();
  return { name: b.meta.venue, from: day(starts[0]), to: day(starts.at(-1)), headcount: counted.reduce((n, g) => n + g.size, 0) };
};

async function weather(eventId, body) {
  const outdoor = body?.outdoor === undefined ? true : body.outdoor;
  if (typeof outdoor !== 'boolean') throw new Problem(400, 'Say whether the evening is outdoors with true or false.');
  const places = await listPlaces(eventId), spot = places.find(p => p.kind === 'gate' && p.main) || places.find(p => p.kind === 'gate') || places[0];
  if (!spot) throw new Problem(400, 'Mark the venue on the map first.');
  const { name, ...rest } = await read(eventId, inputs, { missing: NO_EVENT });
  return weatherCard({ eventId, venue: { name, latitude: spot.lat, longitude: spot.lng }, outdoor, ...rest });
}

export const routes = [
  { method: 'POST', path: at('e', 'weather'), limit: ['weather', WEATHER_PER_MINUTE], run: async ({ params: [id], token, body }) => { await asHost(id, token); return weather(id, body); } }
];
