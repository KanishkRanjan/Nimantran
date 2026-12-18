import test from 'node:test';
import assert from 'node:assert/strict';
import * as fog from '../../src/risk/hazards/fog.js';
import * as rain from '../../src/risk/hazards/rain.js';
import * as snow from '../../src/risk/hazards/snow.js';
import * as cold from '../../src/risk/hazards/cold.js';
import * as cyclone from '../../src/risk/hazards/cyclone.js';
import * as airline from '../../src/risk/hazards/airline.js';
import * as trains from '../../src/risk/hazards/trains.js';
import * as waitlist from '../../src/risk/hazards/waitlist.js';
import * as news from '../../src/risk/hazards/news.js';
import { BUNDLED } from '../../src/risk/data.js';
import { NOW, leg, alert, alerts } from './fakes.js';

const ctx = (more = {}) => ({ now: NOW, data: { ...BUNDLED, alerts: alerts(), ...more } });
const first = out => [out].flat().filter(Boolean)[0] || null;

test('fog: a train that may be cancelled depending on its start day is medium, not high', () => {
  const f = first(fog.check(leg({ mode: 'train', number: '12505', dep: '2026-12-10T08:00' }), ctx()));
  assert.equal(f.level, 'medium'); assert.match(f.reason, /may be cancelled for fog/);
});
test('fog: a shortened train names the part that does not run', () => {
  const f = first(fog.check(leg({ mode: 'train', number: '14681', dep: '2026-12-20T08:00' }), ctx()));
  assert.equal(f.level, 'high'); assert.match(f.reason, /Ambala Cantt to Jalandhar City/);
});
test('fog: a dense fog alert at either end touches a flight', () => {
  const f = first(fog.check(leg({ mode: 'flight', dep: '2026-12-21T07:00', arr: '2026-12-21T08:30', from: 'Delhi', to: 'Amritsar' }), ctx({ alerts: alerts(alert({ kind: 'fog', severity: 'Moderate', areas: ['Amritsar', 'Ludhiana'], headline: 'Dense Fog over Amritsar' })) })));
  assert.equal(f.level, 'medium'); assert.match(f.reason, /Dense Fog over Amritsar/);
});
test('alerts: an expired alert, one for another place, or one after the trip are ignored', () => {
  const trip = leg({ dep: '2026-12-21T07:00', arr: '2026-12-21T09:00', from: 'Chennai', to: 'Bengaluru' });
  for (const a of [alert({ expires: '2026-12-20T09:00:00+05:30' }), alert({ areas: ['Madurai'], headline: 'over Madurai' }), alert({ onset: '2026-12-22T00:00:00+05:30', expires: '2026-12-23T00:00:00+05:30' })]) assert.notEqual(first(rain.check(trip, ctx({ alerts: alerts(a) }))).source.name, alert().source.name);
});
test('alerts: severity maps to level, and a flood alert counts as heavy rain', () => {
  const trip = leg({ dep: '2026-12-21T07:00', from: 'Chennai' });
  assert.equal(first(rain.check(trip, ctx({ alerts: alerts(alert({ kind: 'flood', severity: 'Extreme' })) }))).level, 'high');
  assert.equal(first(rain.check(trip, ctx({ alerts: alerts(alert({ severity: 'Minor' })) }))).level, 'low');
});
test('rain history: Chennai in December cites the counted days and IMD threshold', () => {
  const f = first(rain.check(leg({ dep: '2026-12-21T07:00', from: 'Chennai', to: 'Mumbai' }), ctx()));
  assert.equal(f.level, 'low'); assert.match(f.reason, /^Chennai: 6 of 310 December days in 2016–2025 had at least 64.5 mm of rain/);
  assert.equal(f.source.url, BUNDLED.climate.url);
});
test('snow history: Srinagar in January is medium', () => {
  const f = first(snow.check(leg({ dep: '2027-01-05T07:00', from: 'Delhi', to: 'Srinagar' }), ctx()));
  assert.equal(f.level, 'medium'); assert.match(f.reason, /^Srinagar: 99 of 310 January days/);
});
test('cold: a cold wave alert outranks cold history', () => {
  const f = first(cold.check(leg({ dep: '2026-12-21T07:00', from: 'Amritsar', to: 'Delhi' }), ctx({ alerts: alerts(alert({ kind: 'cold', severity: 'Severe', areas: ['Amritsar'], headline: 'Cold wave over Amritsar' })) })));
  assert.equal(f.level, 'high'); assert.match(f.reason, /Cold wave over Amritsar/);
});
test('cyclone: a cyclone more than 500 km away is ignored', () => {
  const far = alert({ kind: 'cyclone', areas: [], lat: 10, lon: 95, radiusKm: 500 });
  assert.equal(first(cyclone.check(leg({ dep: '2026-12-21T07:00', from: 'Kolkata', to: 'Bhubaneswar' }), ctx({ alerts: alerts(far) }))), null);
});
test('airline: the latest DGCA month before today is used, with the airline name', () => {
  const f = airline.check(leg({ mode: 'flight', number: '6E2134' }), ctx());
  assert.equal(f.level, 'low'); assert.equal(f.reason, 'IndiGo cancelled 0.33% of its domestic flights in August 2026 (DGCA).');
  assert.equal(airline.check(leg({ mode: 'flight', airline: 'SG', number: 'ZZ1' }), ctx()).reason, 'SpiceJet cancelled 18% of its domestic flights in October 2026 (DGCA).');
  assert.equal(airline.check(leg({ mode: 'flight', airline: 'SG', number: 'ZZ1' }), ctx()).level, 'high');
  assert.equal(airline.check(leg({ mode: 'flight', airline: '6E', number: 'ZZ1' }), { ...ctx(), now: Date.parse('2026-01-15T00:00:00Z') }).reason, 'IndiGo cancelled 9.65% of its domestic flights in December 2025 (DGCA).');
});
test('airline: an airline DGCA does not list is a missing input, not a guess', () => {
  const f = airline.check(leg({ mode: 'flight', airline: 'ZZ', number: 'ZZ1' }), ctx());
  assert.equal(f.level, 'missing'); assert.match(f.reason, /No DGCA cancellation figure for airline ZZ/);
});
test('trains: a railway notice for this train and day is high when cancelled, medium when diverted', () => {
  const notices = { name: 'Railway notices', url: 'https://example.org/n', checked: '2026-12-20', items: [{ number: '22401', kind: 'cancelled', dates: ['2026-12-21'] }, { number: '22402', kind: 'diverted', detail: 'via Kanpur' }] };
  assert.equal(trains.check(leg({ mode: 'train', number: '22401', dep: '2026-12-21T07:00' }), ctx({ notices })).level, 'high');
  assert.equal(trains.check(leg({ mode: 'train', number: '22401', dep: '2026-12-22T07:00' }), ctx({ notices })), null);
  assert.match(trains.check(leg({ mode: 'train', number: '22402', dep: '2026-12-22T07:00' }), ctx({ notices })).reason, /diverted on 2026-12-22 \(via Kanpur\)/);
});
test('waitlist: long waits are high, short ones medium, RAC low, all labelled simulated', () => {
  const w = (status, position) => waitlist.check(leg({ booking: { status, position, simulated: true } }));
  assert.equal(w('waitlist', 20).level, 'high'); assert.equal(w('waitlist', 3).level, 'medium'); assert.equal(w('rac').level, 'low'); assert.equal(w('waitlist').level, 'missing');
  assert.match(w('waitlist', 3).reason, /position 3 \(simulated\)/); assert.match(w('waitlist', 3).source.name, /Simulated/);
  assert.equal(waitlist.applies(leg({ booking: { status: 'confirmed' } })), false);
});
test('news: a confirmed road closure on the route is high, a reported one medium, elsewhere nothing', () => {
  const story = (status, places) => ({ headline: 'Expressway shut after landslide', url: 'https://example.org/s', outlet: 'Example Times', status, places, at: '2026-12-21T05:00:00+05:30' });
  const trip = leg({ dep: '2026-12-21T07:00', arr: '2026-12-21T15:00', from: 'Delhi', to: 'Dehradun' });
  assert.equal(news.check(trip, ctx({ news: [story('reported', ['Dehradun']), story('confirmed', ['Dehradun'])] })).level, 'high');
  assert.match(news.check(trip, ctx({ news: [story('reported', ['Dehradun'])] })).reason, /^Reported: Expressway shut/);
  assert.equal(news.check(trip, ctx({ news: [story('confirmed', ['Chennai'])] })), null);
});
