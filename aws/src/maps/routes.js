import { Problem, hash } from '../../../src/wedding.js';
import { read } from '../store.js';
import { listPlaces, putPlace, removePlace, loadDemo } from './places.js';
import { directions } from './directions.js';

const NO_EVENT = 'This book doesn’t open with that link. Check you copied all of it.', NO_GUEST = 'This link doesn’t work. Ask the family for a new one.';
const INCOMPLETE = 'This link is incomplete. Copy all of it and try again.', TOKEN = /^[a-z2-9]{20,32}$/;
export const DIRECTIONS_PER_MINUTE = 12;
const at = (side, rest) => new RegExp(`^/api/${side}/([a-z2-9]{12})/${rest}$`);

const checked = token => { if (typeof token !== 'string' || !TOKEN.test(token)) throw new Problem(404, INCOMPLETE); return token; };
async function asHost(eventId, token) {
  const keyHash = await hash(checked(token));
  await read(eventId, b => { if (b.meta.keyHash !== keyHash) throw new Problem(404, NO_EVENT); }, { missing: NO_EVENT });
}
const asGuest = (eventId, token) => read(eventId, b => b.byToken(checked(token)).id, { missing: NO_GUEST });
const asked = body => ({ stepFree: body.stepFree, travel: body.travel, lang: body.lang });

const EDITS = { 'place.put': (id, data) => putPlace(id, data), 'place.remove': (id, data) => removePlace(id, data?.id), 'places.demo': id => loadDemo(id) };

export const routes = [
  { method: 'GET', path: at('w', 'places'), run: async ({ params: [id], token }) => { await asHost(id, token); return { places: await listPlaces(id) }; } },
  {
    method: 'POST', path: at('w', 'places'), run: async ({ params: [id], token, body }) => {
      await asHost(id, token); const edit = EDITS[body.type]; if (!edit) throw new Problem(400, 'Unknown action.');
      await edit(id, body.data); return { places: await listPlaces(id) };
    }
  },
  { method: 'POST', path: at('w', 'directions'), limit: ['directions', DIRECTIONS_PER_MINUTE], run: async ({ params: [id], token, body }) => { await asHost(id, token); return directions(id, body.from, asked(body)); } },
  { method: 'POST', path: at('g', 'directions'), limit: ['directions', DIRECTIONS_PER_MINUTE], run: async ({ params: [id], token, body }) => directions(id, body.from, { ...asked(body), guestId: await asGuest(id, token) }) }
];
