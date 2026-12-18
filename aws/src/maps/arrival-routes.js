import { Problem, hash } from '../../../src/wedding.js';
import { read } from '../store.js';
import { listArrivals, setWelcome, walk, share, guestArrival } from './arrivals.js';

const NO_EVENT = 'This book doesn’t open with that link. Check you copied all of it.';
const INCOMPLETE = 'This link is incomplete. Copy all of it and try again.', TOKEN = /^[a-z2-9]{20,32}$/;
const at = (side, rest) => new RegExp(`^/api/${side}/([a-z2-9]{12})/${rest}$`);

const checked = token => { if (typeof token !== 'string' || !TOKEN.test(token)) throw new Problem(404, INCOMPLETE); return token; };
async function asHost(eventId, token) {
  const keyHash = await hash(checked(token));
  await read(eventId, b => { if (b.meta.keyHash !== keyHash) throw new Problem(404, NO_EVENT); }, { missing: NO_EVENT });
}

const EDITS = { 'welcome.put': (id, data) => setWelcome(id, data).then(guests => ({ guests })), 'walk.demo': (id, data) => walk(id, data) };

export const routes = [
  { method: 'GET', path: at('w', 'arrivals'), run: async ({ params: [id], token }) => { await asHost(id, token); return { guests: await listArrivals(id) }; } },
  {
    method: 'POST', path: at('w', 'arrivals'), run: async ({ params: [id], token, body }) => {
      await asHost(id, token); const edit = EDITS[body.type]; if (!edit) throw new Problem(400, 'Unknown action.');
      return edit(id, body.data);
    }
  },
  { method: 'GET', path: at('g', 'arrival'), run: ({ params: [id], token }) => guestArrival(id, checked(token)) },
  { method: 'POST', path: at('g', 'location'), run: ({ params: [id], token, body }) => share(id, checked(token), body) }
];
