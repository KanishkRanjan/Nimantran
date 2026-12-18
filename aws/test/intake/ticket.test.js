import test from 'node:test';
import assert from 'node:assert/strict';
import { GetCommand } from '@aws-sdk/lib-dynamodb';
import { store, details, ist } from '../core/setup.js';
import { TICKETS, fakeTicketWorld } from './fakes.js';

Object.assign(process.env, { INTAKE_BUCKET: 'cards-bucket', INTAKE_PROJECT_ARN: 'arn:aws:bedrock:us-east-1:111111111111:data-automation-project/invite', INTAKE_PROFILE_ARN: 'arn:aws:bedrock:us-east-1:111111111111:data-automation-profile/us.data-automation-v1' });
const { io } = await import('../../src/intake/invite.js');
const { readTicket, saveTicket, shareTicket, handler, classify, tripFrom } = await import('../../src/intake/ticket.js');

const NOW = Date.parse('2026-12-18T06:00Z');
io.now = () => NOW;
const file = (name, travellerId = 'trav-1') => ({ travellerId, docId: name, type: TICKETS[name] });
const trainDep = '2026-12-25T17:30', trainArr = '2026-12-26T08:45';

async function bookWithGuest() {
  const { id } = await store.createBook(details({ start: ist(72) }));
  await store.change(id, b => b.act('guests.add', { guests: [{ name: 'Asha Verma', size: 2, rsvp: 'none' }] }));
  const guest = await store.read(id, b => b.guests()[0]);
  return { id, token: guest.token };
}
const hostCars = id => store.read(id, b => b.hostView().cars);
const hostGuest = id => store.read(id, b => b.hostView().guests[0]);

test('a train ticket is read into fields with confidence and a valid train number', async () => {
  fakeTicketWorld(io);
  const t = await readTicket(file('train'));
  assert.equal(t.mode, 'train');
  assert.deepEqual(t.number, { value: '12963', confidence: 0.95, low: false });
  assert.equal(t.pnr.value, '4512398760'); assert.equal(t.from.value, 'Mumbai Central');
  assert.equal(t.dep.value, trainDep); assert.equal(t.arr.value, trainArr); assert.deepEqual(t.review, []);
});

test('a flight number is accepted by pattern, and a low-confidence arrival is flagged and kept', async () => {
  fakeTicketWorld(io);
  const t = await readTicket(file('flight'));
  assert.equal(t.mode, 'flight'); assert.equal(t.number.value, '6E2045');
  assert.deepEqual(t.arr, { value: '2026-12-26T07:55', confidence: 0.55, low: true });
  assert.deepEqual(t.review, ['arr']);
});

test('an invalid number, a bad PNR and an arrival before departure are all flagged', async () => {
  fakeTicketWorld(io);
  const t = await readTicket(file('badnumber'));
  assert.equal(t.mode, null); assert.equal(t.number.low, true); assert.equal(t.pnr.low, true); assert.equal(t.arr.low, true);
  assert.deepEqual(classify('१२९६३'), { mode: 'train', number: '12963' });
  assert.deepEqual(classify('ai 441'), { mode: 'flight', number: 'AI441' });
  assert.equal(classify('12963 12964').mode, null);
});

test('a file that is not a ticket is refused', async () => {
  fakeTicketWorld(io, { match: false });
  await assert.rejects(readTicket(file('train')), { name: 'NotATicket' });
});

test('forwarded ticket with consent: the guest trip is set and a pickup shows in the host view', async () => {
  fakeTicketWorld(io);
  const { id, token } = await bookWithGuest();
  assert.deepEqual(await hostCars(id), []);
  await saveTicket(file('train'), await readTicket(file('train')));
  const out = await shareTicket({ travellerId: 'trav-1', docId: 'train', weddingId: id, token, consent: true });
  assert.equal(out.shared, true);
  const g = await hostGuest(id);
  assert.deepEqual(g.trip, { mode: 'train', number: '12963', dep: trainDep, arr: trainArr, drop: 'Station' });
  assert.equal(g.rsvp, 'yes'); assert.equal(g.key, `train|12963|2026-12-25`);
  const cars = await hostCars(id);
  assert.equal(cars.length, 1); assert.equal(cars[0].from, 'Station'); assert.equal(cars[0].who[0].name, 'Asha Verma');
  const saved = (await store.ddb.send(new GetCommand({ TableName: store.TABLE, Key: { pk: 'U#trav-1', sk: 'DOC#train' } }))).Item;
  assert.equal(saved.state, 'shared');
});

test('without consent nothing reaches the host', async () => {
  fakeTicketWorld(io);
  const { id, token } = await bookWithGuest();
  await saveTicket(file('train', 'trav-2'), await readTicket(file('train', 'trav-2')));
  for (const consent of [false, undefined, 'yes', 1]) assert.deepEqual(await shareTicket({ travellerId: 'trav-2', docId: 'train', weddingId: id, token, consent }), { shared: false });
  const g = await hostGuest(id);
  assert.equal(g.trip, null); assert.equal(g.rsvp, 'none'); assert.deepEqual(await hostCars(id), []);
});

test('a low field must be corrected by the guest before sharing, and the correction is what is saved', async () => {
  fakeTicketWorld(io);
  const { id, token } = await bookWithGuest();
  await saveTicket(file('flight', 'trav-3'), await readTicket(file('flight', 'trav-3')));
  const base = { travellerId: 'trav-3', docId: 'flight', weddingId: id, token, consent: true };
  await assert.rejects(shareTicket(base), /Check the arrival/);
  assert.equal((await hostGuest(id)).trip, null);
  await shareTicket({ ...base, edits: { arr: '2026-12-26T08:05' } });
  assert.equal((await hostGuest(id)).trip.arr, '2026-12-26T08:05'); assert.equal((await hostGuest(id)).trip.drop, 'Airport');
});

test('sharing needs a saved readable ticket', async () => {
  fakeTicketWorld(io, { match: false });
  const { id, token } = await bookWithGuest();
  await assert.rejects(shareTicket({ travellerId: 'trav-4', docId: 'nothing', weddingId: id, token, consent: true }), /no ticket/);
  await handler(file('train', 'trav-4'));
  await assert.rejects(shareTicket({ travellerId: 'trav-4', docId: 'train', weddingId: id, token, consent: true }), /no ticket/);
});

test('the PNR is never logged and never reaches the book', async () => {
  fakeTicketWorld(io);
  const { id, token } = await bookWithGuest();
  const lines = [], orig = console.log; console.log = (...a) => lines.push(a.join(' '));
  try {
    await handler(file('train', 'trav-5'));
    await shareTicket({ travellerId: 'trav-5', docId: 'train', weddingId: id, token, consent: true });
  } finally { console.log = orig; }
  assert.ok(lines.length >= 2);
  for (const l of lines) assert.ok(!l.includes('4512398760'));
  assert.ok(!JSON.stringify(await store.read(id, b => [b.hostView(), b.guestView(token)])).includes('4512398760'));
});

test('the ticket is kept under its traveller only and expires a week after arrival', async () => {
  fakeTicketWorld(io);
  assert.deepEqual(await handler(file('train', 'trav-6')), { docId: 'train', state: 'read', review: [] });
  const saved = (await store.ddb.send(new GetCommand({ TableName: store.TABLE, Key: { pk: 'U#trav-6', sk: 'DOC#train' } }))).Item;
  assert.equal(saved.kind, 'ticket'); assert.equal(saved.ttl, Date.parse('2026-12-26T08:45:00+05:30') / 1000 + 7 * 86400);
  fakeTicketWorld(io, { match: false });
  assert.deepEqual(await handler(file('flight', 'trav-6')), { docId: 'flight', state: 'unreadable', review: [] });
});

test('tripFrom refuses a ticket with no usable number', async () => {
  fakeTicketWorld(io);
  assert.throws(() => tripFrom(await0(), {}), /Check/);
  function await0() { return { number: { value: null, low: true }, dep: { value: trainDep, low: false }, arr: { value: trainArr, low: false } }; }
});
