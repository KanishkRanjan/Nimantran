import test from 'node:test';
import assert from 'node:assert/strict';
import '../core/setup.js';
import { TICKETS, fakeTicketWorld } from './fakes.js';
import { fakeScheduler, target } from '../radar/fakes.js';

Object.assign(process.env, { INTAKE_BUCKET: 'cards-bucket', INTAKE_PROJECT_ARN: 'arn:aws:bedrock:us-east-1:111111111111:data-automation-project/invite', INTAKE_PROFILE_ARN: 'arn:aws:bedrock:us-east-1:111111111111:data-automation-profile/us.data-automation-v1' });
const { io } = await import('../../src/intake/invite.js');
const { readTicket, saveTicket } = await import('../../src/intake/ticket.js');
const { saveTrip, getTrip, listTrips, tripFromTicket, watchTrip, riskCard, legOf } = await import('../../src/intake/trips.js');
const radar = await import('../../src/radar/radar.js');
const { istMs } = await import('../../src/radar/rules.js');

const NOW = istMs('2026-12-18', '12:00');
io.now = () => NOW;
const file = { travellerId: 'trav-9', docId: 'train', type: TICKETS.train };
const story = { headline: 'Dense fog slows trains into Udaipur', url: 'https://example.invalid/fog', outlet: 'example.invalid', status: 'reported', type: 'weather', places: ['Udaipur City'], from: '2026-12-25', to: '2026-12-26', modes: ['train'], airlines: [], trains: [], travel: true };

async function ready() {
  fakeTicketWorld(io);
  await saveTicket(file, await readTicket(file));
  radar.io.now = () => NOW;
  radar.io.scheduler = fakeScheduler();
}

test('the same ticket as a personal trip and as an event trip gets the same schedules and the same score', async () => {
  await ready();
  await tripFromTicket({ travellerId: 'trav-9', docId: 'train', tripId: 'personal' });
  await tripFromTicket({ travellerId: 'trav-9', docId: 'train', tripId: 'event', eventId: 'ev-wedding', guestId: 'g-1' });
  const personal = await getTrip('trav-9', 'personal'), event = await getTrip('trav-9', 'event');
  assert.equal(personal.eventId, null); assert.equal(event.eventId, 'ev-wedding');
  assert.deepEqual(personal.trip, event.trip);

  const a = await watchTrip('trav-9', 'personal', { target }), b = await watchTrip('trav-9', 'event', { target });
  assert.ok(a.length >= 2);
  assert.deepEqual(a.map(({ kind, at }) => [kind, at]), b.map(({ kind, at }) => [kind, at]));
  const expressions = radar.io.scheduler.calls.map(c => [JSON.parse(c.Target.Input).fire.kind, c.ScheduleExpression]);
  assert.deepEqual(expressions.slice(0, a.length), expressions.slice(a.length));
  assert.equal(JSON.parse(radar.io.scheduler.calls[0].Target.Input).fire.eventId, 'U-trav-9');
  assert.equal(JSON.parse(radar.io.scheduler.calls[a.length].Target.Input).fire.eventId, 'ev-wedding');

  assert.deepEqual(await riskCard('trav-9', 'personal', { now: NOW }), await riskCard('trav-9', 'event', { now: NOW }));
});

test('news matching treats a personal trip and an event trip alike, and a match changes the score', async () => {
  await ready();
  await tripFromTicket({ travellerId: 'trav-9', docId: 'train', tripId: 'p2' });
  await tripFromTicket({ travellerId: 'trav-9', docId: 'train', tripId: 'e2', eventId: 'ev-wedding', guestId: 'g-1' });
  const plain = await riskCard('trav-9', 'p2', { now: NOW }), p = await riskCard('trav-9', 'p2', { now: NOW, stories: [story] }), e = await riskCard('trav-9', 'e2', { now: NOW, stories: [story] });
  assert.deepEqual(p, e);
  assert.ok(p.reasons.some(r => r.includes('Dense fog slows trains into Udaipur')));
  assert.ok(p.score > plain.score);
  const none = await riskCard('trav-9', 'p2', { now: NOW, stories: [{ ...story, places: ['Chennai'] }] });
  assert.equal(none.score, plain.score); assert.ok(!none.reasons.some(r => r.includes('Dense fog')));
});

test('trips live under the traveller with or without an event, and expire a week after arrival', async () => {
  const trip = { mode: 'flight', number: 'AI441', dep: '2027-01-10T06:00', arr: '2027-01-10T08:00', drop: 'Airport' };
  await saveTrip('trav-10', { tripId: 'exam', trip, from: 'Delhi', to: 'Pune' });
  await saveTrip('trav-10', { tripId: 'wedding', eventId: 'ev-1', trip, from: 'Delhi', to: 'Udaipur' });
  assert.deepEqual((await listTrips('trav-10')).map(t => [t.tripId, t.eventId]).sort(), [['exam', null], ['wedding', 'ev-1']]);
  assert.equal((await getTrip('trav-10', 'exam')).ttl, Date.parse('2027-01-10T08:00:00+05:30') / 1000 + 7 * 86400);
  assert.equal(legOf(await getTrip('trav-10', 'exam')).to, 'Pune');
  await assert.rejects(getTrip('trav-10', 'nope'), /no such trip/);
  await assert.rejects(saveTrip('trav-10', { trip: { mode: 'bus' } }), /needs a mode/);
});

test('a trip from a ticket needs a readable ticket and a checked time', async () => {
  fakeTicketWorld(io);
  await assert.rejects(tripFromTicket({ travellerId: 'trav-11', docId: 'train' }), /no ticket/);
  await saveTicket({ ...file, travellerId: 'trav-11', docId: 'flight', type: TICKETS.flight }, await readTicket({ ...file, travellerId: 'trav-11', docId: 'flight', type: TICKETS.flight }));
  await assert.rejects(tripFromTicket({ travellerId: 'trav-11', docId: 'flight' }), /Check the arrival/);
  const t = await tripFromTicket({ travellerId: 'trav-11', docId: 'flight', edits: { arr: '2026-12-26T08:05' } });
  assert.equal(t.trip.drop, 'Airport');
});
