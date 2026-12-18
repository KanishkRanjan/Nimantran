import { trainNumber } from '../../web/fog.js';
import { clean } from './tools.js';
import { invitation, readback, replied } from './words.js';

export const PEOPLE = { min: 1, max: 30 };
export const MAX_TOOL_CALLS = 20;
const MODES = ['flight', 'train', 'bus', 'road'], DROP = { flight: 'Airport', train: 'Station', bus: 'Bus stand', road: 'Gate' };
const STAMP = /^\d{4}-\d\d-\d\dT\d\d:\d\d$/, FLIGHT = /^(?:[A-Z]{2}|[A-Z]\d|\d[A-Z])\d{1,4}[A-Z]?$/;
const digits = v => String(v ?? '').replace(/[०-९]/g, d => d.charCodeAt(0) - 0x966);
export const flightNumber = text => { const s = digits(text).toUpperCase().replace(/[\s.-]+/g, ''); return FLIGHT.test(s) && /[A-Z]/.test(s) ? s : ''; };
const stamp = v => { const s = digits(v).trim(); return STAMP.test(s) && !Number.isNaN(Date.parse(s + ':00Z')) ? s : ''; };
const field = (type, description, more = {}) => ({ type, description, ...more });

export const rsvpSpecs = [
  { name: 'get_invitation', description: 'Get the invitation for this guest and the words to read aloud.', inputSchema: { json: JSON.stringify({ type: 'object', properties: {}, required: [] }) } },
  { name: 'check_reply', description: 'Check the guest’s reply and get the words to read back to them. Nothing is saved yet.', inputSchema: { json: JSON.stringify({ type: 'object', required: ['coming'], properties: {
    coming: field('string', 'yes or no', { enum: ['yes', 'no'] }),
    people: field('integer', 'How many people are coming in all, counting the guest.'),
    mode: field('string', 'How they travel.', { enum: MODES }),
    number: field('string', 'The flight or train number, or the bus number if they know it.'),
    leaves: field('string', 'When they leave, YYYY-MM-DDTHH:MM, Indian time.'),
    arrives: field('string', 'When they arrive, YYYY-MM-DDTHH:MM, Indian time.') } }) } },
  { name: 'save_reply', description: 'Save the reply that was just read back, once the guest has clearly said it is right.', inputSchema: { json: JSON.stringify({ type: 'object', properties: {}, required: [] }) } }
].map(toolSpec => ({ toolSpec }));

const ASK = {
  coming: 'Ask whether they will be able to come, then call check_reply again.',
  people: `Ask how many people are coming in all, a number from ${PEOPLE.min} to ${PEOPLE.max}, then call check_reply again.`,
  train: 'That is not a train number. Ask for the 5-digit train number again, then call check_reply again.',
  flight: 'That is not a flight number. Ask for the flight number again, like 6E 2134, then call check_reply again.',
  times: 'Ask when they leave and when they arrive, then call check_reply again.',
  order: 'The arrival has to be after the departure. Ask for both times again, then call check_reply again.',
  mode: 'Ask how they are travelling: flight, train, bus or road. Then call check_reply again.'
};

export function shape(input, kept) {
  if (input.coming === 'no') return { reply: { rsvp: 'no' } };
  if (input.coming !== 'yes') return { ask: ASK.coming };
  const size = Number(digits(input.people));
  if (!Number.isInteger(size) || size < PEOPLE.min || size > PEOPLE.max) return { ask: ASK.people };
  if (input.mode === undefined || input.mode === null || input.mode === '') return { reply: { rsvp: 'yes', size, trip: kept ?? null } };
  if (!MODES.includes(input.mode)) return { ask: ASK.mode };
  const number = input.mode === 'train' ? trainNumber(input.number) : input.mode === 'flight' ? flightNumber(input.number) : input.mode === 'bus' ? clean(input.number, 24).toUpperCase().replace(/[\s-]+/g, '') : '';
  if (!number && (input.mode === 'train' || input.mode === 'flight')) return { ask: ASK[input.mode] };
  const dep = stamp(input.leaves), arr = stamp(input.arrives);
  if (!dep || !arr) return { ask: ASK.times };
  if (arr <= dep) return { ask: ASK.order };
  return { reply: { rsvp: 'yes', size, trip: { mode: input.mode, number, dep, arr, drop: DROP[input.mode] } } };
}

export function rsvpToolbox({ eventId, guestId, read, change }) {
  let seen = null, held = null, calls = 0;
  const no = next => ({ result: { saved: false, next } }), restart = 'Call get_invitation again and read it aloud.';
  const tools = {
    async get_invitation() {
      const got = await read(eventId, book => { const g = book.guest(guestId), v = book.guestView(g.token); return { name: v.guest.name, host: v.event.hosts[0].name, venue: v.event.venue, city: v.event.city, start: v.event.start, replied: g.replied ?? null, trip: g.trip ?? null, plan: !!g.plan }; });
      seen = { replied: got.replied, trip: got.trip }; held = null;
      if (got.plan) return { read: true, result: { guest_name: clean(got.name), next: 'Say that the family has a travel plan for them on their invitation page, and say goodbye.' } };
      return { read: true, result: { guest_name: clean(got.name), event_starts: got.start, speak: invitation({ host: clean(got.host, 60), venue: clean(got.venue, 120), city: clean(got.city, 60), start: got.start }), next: 'Wait for the guest to answer.' } };
    },
    async check_reply(input) {
      held = null; if (!seen) return no(restart);
      const { reply, ask } = shape(input, seen.trip); if (ask) return no(ask);
      held = reply;
      return { read: true, result: { saved: false, speak: readback(reply), next: 'Wait for the guest to say whether this is right.' } };
    },
    async save_reply(input, answered) {
      if (!held) return no('Call check_reply with the guest’s answers first, and read its "speak" aloud.');
      if (!answered) return no('Read the "speak" from check_reply aloud in full, ask if it is right, and wait for the guest to answer.');
      if (answered !== 'yes') return no('The guest has not clearly said yes. Ask what should change and call check_reply again, or ask once more whether it is right.');
      const reply = held, saved = await change(eventId, book => {
        const g = book.guest(guestId); if ((g.replied ?? null) !== seen.replied || g.plan) return false;
        book.guestAct(g.token, 'rsvp', { ...reply, elder: g.elder, city: g.city }); return true;
      });
      held = null;
      if (!saved) { seen = null; return no('Tell the guest that their reply was just changed on the invitation page. ' + restart); }
      return { done: true, rsvp: reply.rsvp, result: { saved: true, speak: replied(reply.rsvp), next: 'Say a short goodbye.' } };
    }
  };
  return async (name, content, answered) => {
    if (!Object.hasOwn(tools, name)) return no('Carry on with the guest’s reply to the invitation.');
    if (++calls > MAX_TOOL_CALLS) return no('Say goodbye, and ask the guest to reply with the buttons on the page.');
    let input; try { input = JSON.parse(content || '{}'); } catch { return no('Call the tool again with valid input.'); }
    try { return await tools[name](input && typeof input === 'object' && !Array.isArray(input) ? input : {}, answered); }
    catch (e) { return no(e.status === 404 ? 'Say that this invitation is no longer in the guest book, and ask them to ring the family.' : e.status === 400 ? 'Say that nothing was saved, and check the answers with the guest again.' : 'Say that it didn’t work and nothing was saved, and ask the guest to use the buttons on the page.'); }
  };
}
