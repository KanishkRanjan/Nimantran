import { Problem, hash } from '../../../src/wedding.js';
import { read } from '../store.js';
import { answer, greeting } from './answer.js';
import { listFacts, putFact, removeFact, TOPICS } from './facts.js';
import { listAsks, clearAsk } from './asks.js';
import { whatsappFor } from './whatsapp.js';

const NO_EVENT = 'This book doesn’t open with that link. Check you copied all of it.', NO_GUEST = 'This link doesn’t work. Ask the family for a new one.';
const INCOMPLETE = 'This link is incomplete. Copy all of it and try again.', TOKEN = /^[a-z2-9]{20,32}$/;
const at = side => new RegExp(`^/api/${side}/([a-z2-9]{12})/helpline$`);

const checked = token => { if (typeof token !== 'string' || !TOKEN.test(token)) throw new Problem(404, INCOMPLETE); return token; };
async function asHost(eventId, token) {
  const keyHash = await hash(checked(token));
  return read(eventId, b => { if (b.meta.keyHash !== keyHash) throw new Problem(404, NO_EVENT); return b.meta.lang; }, { missing: NO_EVENT });
}
const asGuest = (eventId, token) => read(eventId, b => { const g = b.byToken(checked(token)); return { guestId: g.id, rsvp: g.rsvp }; }, { missing: NO_GUEST });
const lang = v => v === 'hi' ? 'hi' : v === 'en' ? 'en' : undefined;

const board = async id => { const [facts, asks] = await Promise.all([listFacts(id), listAsks(id)]); return { facts, asks, topics: TOPICS }; };
const EDITS = {
  'fact.put': async (id, data) => { await putFact(id, data); return board(id); },
  'fact.remove': async (id, data) => { await removeFact(id, data?.id); return board(id); },
  'ask.clear': async (id, data) => { await clearAsk(id, data?.id); return board(id); },
  ask: (id, data) => answer({ eventId: id, guestId: null, channel: 'host', question: data?.question, lang: lang(data?.lang) }),
};

export const routes = [
  { method: 'GET', path: at('w'), run: async ({ params: [id], token }) => { await asHost(id, token); return board(id); } },
  { method: 'POST', path: at('w'), run: async ({ params: [id], token, body }) => { await asHost(id, token); const edit = EDITS[body.type]; if (!edit) throw new Problem(400, 'Unknown action.'); return edit(id, body.data); } },
  { method: 'GET', path: at('g'), run: async ({ params: [id], token, query }) => { const { guestId, rsvp } = await asGuest(id, token); return { greeting: await greeting(id, lang(query.lang)), whatsapp: rsvp === 'no' ? null : await whatsappFor(id, guestId, lang(query.lang)) }; } },
  {
    method: 'POST', path: at('g'), run: async ({ params: [id], token, body }) => {
      const { guestId, rsvp } = await asGuest(id, token);
      if (rsvp === 'no') throw new Problem(409, 'The helpline is for guests who are coming.');
      return answer({ eventId: id, guestId, channel: 'web', question: body.question, lang: lang(body.lang) });
    }
  },
];
