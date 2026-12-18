import test from 'node:test';
import assert from 'node:assert/strict';
import { affected, sameStory, place } from '../../src/news/match.js';

const trip = (mode, number, day, arrDay = day) => ({ mode, number, dep: day + 'T08:00', arr: arrDay + 'T20:00', drop: 'Airport' });
const guest = (id, city, t, more = {}) => ({ id, city, rsvp: 'yes', trip: t, ...more });
const story = (more = {}) => ({ type: 'weather', places: ['Delhi'], from: '2026-12-20', to: '2026-12-20', modes: [], airlines: [], trains: [], travel: true, ...more });
const event = (guests, city = 'Udaipur') => ({ city, guests });

test('a story flags guests leaving from the place it names on a day they travel', () => {
  const e = event([guest('a', 'New Delhi', trip('flight', 'ZZ101', '2026-12-20')), guest('b', 'Pune', trip('flight', 'ZZ102', '2026-12-20')), guest('c', 'Delhi', trip('flight', 'ZZ103', '2026-12-22'))]);
  assert.deepEqual(affected(story(), e), ['a']);
});
test('a journey that spans the story dates is flagged, one that ends before is not', () => {
  const e = event([guest('a', 'Delhi', trip('train', '12301', '2026-12-19', '2026-12-21')), guest('b', 'Delhi', trip('train', '12302', '2026-12-18', '2026-12-19'))]);
  assert.deepEqual(affected(story({ from: '2026-12-20', to: '2026-12-21' }), e), ['a']);
});
test('trouble in the event city flags everyone travelling then', () => {
  const e = event([guest('a', 'Pune', trip('flight', 'ZZ1', '2026-12-20')), guest('b', 'Kochi', trip('train', '16301', '2026-12-20'))], 'Udaipur');
  assert.deepEqual(affected(story({ places: ['Udaipur'] }), e), ['a', 'b']);
});
test('a flight story leaves train travellers alone', () => {
  const e = event([guest('a', 'Delhi', trip('flight', 'ZZ1', '2026-12-20')), guest('b', 'Delhi', trip('train', '12301', '2026-12-20')), guest('c', 'Delhi', trip('bus', '', '2026-12-20'))]);
  assert.deepEqual(affected(story({ modes: ['flight'] }), e), ['a']);
  assert.deepEqual(affected(story({ modes: ['road'] }), e), ['c']);
});
test('an airline story flags that airline\'s flights from anywhere', () => {
  const e = event([guest('a', 'Pune', trip('flight', '6E2134', '2026-12-20')), guest('b', 'Pune', trip('flight', 'AI101', '2026-12-20'))]);
  assert.deepEqual(affected(story({ places: [], airlines: ['6E'], modes: ['flight'] }), e), ['a']);
  assert.deepEqual(affected(story({ places: ['Pune'], airlines: ['6E'] }), event([...e.guests, guest('c', 'Pune', trip('train', '12301', '2026-12-20'))])), ['a', 'c']);
});
test('a named train flags only that train', () => {
  const e = event([guest('a', 'Pune', trip('train', '12301', '2026-12-20')), guest('b', 'Pune', trip('train', '12302', '2026-12-20'))]);
  assert.deepEqual(affected(story({ places: [], trains: ['12301'] }), e), ['a']);
  assert.deepEqual(affected(story({ places: ['Pune'], trains: ['12301'] }), e), ['a']);
});
test('a region covers its cities', () => {
  const e = event([guest('a', 'Lucknow', trip('train', '12301', '2026-12-20')), guest('b', 'Chennai', trip('train', '12302', '2026-12-20'))]);
  assert.deepEqual(affected(story({ places: ['North India'] }), e), ['a']);
});
test('guests who said no, have arrived or have no journey are never flagged', () => {
  const t = trip('flight', 'ZZ1', '2026-12-20');
  const e = event([guest('a', 'Delhi', t, { rsvp: 'no' }), guest('b', 'Delhi', t, { arrived: 1 }), guest('c', 'Delhi', null), guest('d', 'Delhi', t, { rsvp: 'none' })]);
  assert.deepEqual(affected(story(), e), []);
});
test('a story that disrupts no journey flags nobody', () => {
  assert.deepEqual(affected(story({ travel: false }), event([guest('a', 'Delhi', trip('flight', 'ZZ1', '2026-12-20'))])), []);
});
test('place names are read the way people write them', () => {
  for (const [a, b] of [['Bombay', 'mumbai'], ['Delhi Airport', 'delhi'], ['Bangalore', 'bengaluru'], ['  New   Delhi ', 'delhi'], ['Indira Gandhi International Airport', 'indira gandhi']]) assert.equal(place(a), b);
});
test('two articles are the same story when type, place and dates agree', () => {
  const a = story({ from: '2026-12-20', to: '2026-12-22' });
  assert.ok(sameStory(a, story({ places: ['New Delhi'], from: '2026-12-21', to: '2026-12-21' })));
  assert.ok(!sameStory(a, story({ type: 'strike' })));
  assert.ok(!sameStory(a, story({ places: ['Pune'] })));
  assert.ok(!sameStory(a, story({ from: '2026-12-23', to: '2026-12-24' })));
  assert.ok(sameStory(story({ type: 'other', places: [], airlines: ['6E'] }), story({ type: 'other', places: ['Pune'], airlines: ['6E'] })));
});

test('stories reach Safar Kundli as headline, link, outlet, status, places, start and length', async () => {
  const { forRisk } = await import('../../src/news/state.js');
  assert.deepEqual(forRisk([{ id: 's-1', headline: 'Fog at Delhi', url: 'https://example.in/f', outlet: 'example.in', summary: 'x', status: 'confirmed', places: ['Delhi'], from: '2026-12-20', to: '2026-12-22', guestIds: ['g1'] }]),
    [{ headline: 'Fog at Delhi', url: 'https://example.in/f', outlet: 'example.in', status: 'confirmed', places: ['Delhi'], at: '2026-12-19T18:30:00.000Z', days: 3 }]);
});
