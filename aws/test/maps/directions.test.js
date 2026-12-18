import { test, beforeEach } from 'node:test'; import assert from 'node:assert/strict';
import { directions, io, along, landmarksOn, mapsLink, NEAR_METRES } from '../../src/maps/directions.js';
import { DEMO_PLACES } from '../../src/maps/demo.js';
import { Problem } from '../../../src/wedding.js';
import { fakeRoutes, fakePlaces, STATION_ROAD, LAKE_ROAD } from './fakes.js';

const real = { ...io }; let routes, geo, places, guests, eventLang;
const book = () => ({ meta: { lang: eventLang }, guests: () => guests });
beforeEach(() => {
  routes = fakeRoutes(); geo = fakePlaces({ 'Station Road': STATION_ROAD, 'Lake Road': LAKE_ROAD, 'Far Road': [77.2, 28.6] }); places = structuredClone(DEMO_PLACES); guests = [{ id: 'g1' }]; eventLang = 'en';
  Object.assign(io, { read: async (id, fn) => fn(book()), list: async () => places, routes, places: geo });
});
const refused = (status, message) => e => e instanceof Problem && e.status === status && message.test(e.message);
const point = p => `${p.lat},${p.lng}`, gate2 = DEMO_PLACES.find(p => p.id === 'gate-2'), lotB = DEMO_PLACES.find(p => p.id === 'lot-b');

test('the lost guest on the demo street reaches gate 2 via lot B, and the link points at gate 2', async () => {
  const d = await directions('e1', 'Station Road');
  assert.deepEqual(d.steps, ['Go past Hanuman temple.', 'Go past Blue water tank.', 'Park in Lot B.', 'Walk to Gate 2.', 'Enter at Gate 2. Ramp on the left of the gate.']);
  assert.equal(d.gate.id, 'gate-2'); assert.equal(d.lot.id, 'lot-b'); assert.match(d.steps.at(-1), /Gate 2/);
  const link = new URL(d.link); assert.equal(link.origin + link.pathname, 'https://www.google.com/maps/dir/');
  assert.equal(link.searchParams.get('destination'), point(gate2)); assert.equal(link.searchParams.get('waypoints'), point(lotB)); assert.equal(link.searchParams.get('travelmode'), 'driving');
});

test('a street is found by Location Service near the venue, and the route comes from Location Service', async () => {
  await directions('e1', 'Station Road');
  assert.deepEqual(geo.calls, [{ QueryText: 'Station Road', BiasPosition: [73.7, 24.601], MaxResults: 1, Language: 'en' }]);
  assert.deepEqual(routes.calls.map(c => c.name), ['CalculateRouteMatrixCommand', 'CalculateRoutesCommand']);
  const [matrix, route] = routes.calls.map(c => c.input);
  assert.deepEqual(matrix.Origins, [{ Position: STATION_ROAD }]); assert.equal(matrix.TravelMode, 'Car'); assert.deepEqual(matrix.RoutingBoundary, { Unbounded: true });
  assert.deepEqual(matrix.Destinations.map(d => d.Position), [[73.6995, 24.6018], [73.702, 24.599]]);
  assert.deepEqual(route, { Origin: STATION_ROAD, Destination: [lotB.lng, lotB.lat], TravelMode: 'Car', LegGeometryFormat: 'Simple' });
});

test('the same guest hears the steps in Hindi', async () => {
  const d = await directions('e1', 'Station Road', { lang: 'hi' });
  assert.deepEqual(d.steps, ['हनुमान मंदिर से आगे निकलिए।', 'नीली पानी की टंकी से आगे निकलिए।', 'पार्किंग B में गाड़ी खड़ी कीजिए।', 'गेट 2 तक पैदल चलिए।', 'गेट 2 से अंदर आइए। गेट के बाईं ओर रैंप है।']);
  assert.equal(d.gate.name, 'गेट 2'); assert.equal(geo.calls[0].Language, 'hi');
});

test('language comes from the call, then the guest, then the event', async () => {
  eventLang = 'hi'; assert.equal((await directions('e1')).lang, 'hi');
  guests = [{ id: 'g1', lang: 'en' }]; assert.equal((await directions('e1', null, { guestId: 'g1' })).lang, 'en');
  assert.equal((await directions('e1', null, { guestId: 'g1', lang: 'hi' })).lang, 'hi');
});

test('from Lake Road the quickest lot is A, but a step-free guest is sent to gate 2', async () => {
  const plain = await directions('e1', 'Lake Road');
  assert.deepEqual([plain.lot.id, plain.gate.id], ['lot-a', 'gate-1']); assert.deepEqual(plain.steps, ['Go past Petrol pump.', 'Park in Lot A.', 'Walk to Gate 1.', 'Enter at Gate 1. Twelve steps up to the gate.']);
  const easy = await directions('e1', 'Lake Road', { stepFree: true });
  assert.deepEqual([easy.lot.id, easy.gate.id, easy.stepFree], ['lot-b', 'gate-2', true]); assert.equal(routes.calls.filter(c => c.name === 'CalculateRouteMatrixCommand').length, 1);
});

test('a guest marked step-free gets the step-free route without asking', async () => {
  guests = [{ id: 'g1', stepFree: true }]; assert.equal((await directions('e1', 'Lake Road', { guestId: 'g1' })).gate.id, 'gate-2');
  guests = [{ id: 'g1', needs: ['stepFree'] }]; assert.equal((await directions('e1', 'Lake Road', { guestId: 'g1' })).gate.id, 'gate-2');
  assert.equal((await directions('e1', 'Lake Road', { guestId: 'g1', stepFree: false })).gate.id, 'gate-1');
});

test('with no starting point every guest gets the main gate and its lot, with no route asked', async () => {
  const d = await directions('e1'); assert.deepEqual([d.gate.id, d.lot.id], ['gate-1', 'lot-a']); assert.deepEqual(d.steps, ['Park in Lot A.', 'Walk to Gate 1.', 'Enter at Gate 1. Twelve steps up to the gate.']);
  assert.equal(routes.calls.length + geo.calls.length, 0);
  places.find(p => p.id === 'gate-1').main = false; assert.equal((await directions('e1')).gate.id, 'gate-1');
});

test('a landmark the guest names is the start, without geocoding, and is not read back to them', async () => {
  const d = await directions('e1', 'I am at the Station Road crossing'); assert.equal(geo.calls.length, 0); assert.equal(d.gate.id, 'gate-2');
  assert.ok(!d.steps.some(s => s.includes('Station Road'))); assert.equal((await directions('e1', 'हनुमान मंदिर के पास')).gate.id, 'gate-2');
});

test('coordinates work as a start and never appear in the link', async () => {
  const d = await directions('e1', { lat: STATION_ROAD[1], lng: STATION_ROAD[0] }); assert.equal(d.gate.id, 'gate-2'); assert.ok(!d.link.includes(String(STATION_ROAD[1])));
});

test('on foot the guest goes straight to the nearest gate', async () => {
  const d = await directions('e1', 'Station Road', { travel: 'walk' }); assert.equal(d.lot, null); assert.equal(d.gate.id, 'gate-2');
  assert.equal(new URL(d.link).searchParams.get('travelmode'), 'walking'); assert.equal(new URL(d.link).searchParams.get('waypoints'), null); assert.equal(routes.calls[0].input.TravelMode, 'Pedestrian');
});

test('a gate with no lot can still be driven to', async () => {
  places = places.filter(p => p.id !== 'lot-b'); const d = await directions('e1', 'Station Road'); assert.equal(d.gate.id, 'gate-2'); assert.equal(d.lot, null);
});

test('refusals a caller can hear', async () => {
  await assert.rejects(directions('e1', 'Nowhere Lane'), refused(404, /couldn’t find that place/));
  await assert.rejects(directions('e1', 'Far Road'), refused(404, /far from the venue/));
  await assert.rejects(directions('e1', { lat: 99, lng: 0 }), refused(400, /latitude/)); await assert.rejects(directions('e1', 'x'.repeat(121)), refused(400, /few words/));
  await assert.rejects(directions('e1', null, { lang: 'fr' }), refused(400, /Hindi or English/)); await assert.rejects(directions('e1', null, { travel: 'fly' }), refused(400, /car or walk/));
  await assert.rejects(directions('e1', null, { stepFree: 'yes' }), refused(400, /step-free/)); await assert.rejects(directions('e1', null, { guestId: 'nobody' }), refused(404, /link doesn’t work/));
  places.forEach(p => { p.stepFree = false; }); await assert.rejects(directions('e1', null, { stepFree: true }), refused(404, /No step-free gate/));
  places = places.filter(p => p.kind === 'landmark'); await assert.rejects(directions('e1'), refused(404, /haven’t marked the gates/));
});

test('no road from the guest hands over rather than guessing', async () => {
  io.routes = fakeRoutes({ broken: true }); await assert.rejects(directions('e1', 'Station Road'), refused(502, /couldn’t find a road/));
});

test('landmarks count only near the route, in the order met, at most four', () => {
  const line = [{ lat: 0, lng: 0 }, { lat: 0, lng: 0.01 }], mark = (id, lng, lat = 0) => ({ id, lat, lng });
  assert.ok(Math.abs(along(line, mark('a', 0.005, 0.0005)).off - 55.6) < 1);
  const marks = [mark('far', 0.002, 0.001), mark('b', 0.006), mark('a', 0.001, 0.0006), mark('c', 0.007), mark('d', 0.008), mark('e', 0.009)];
  assert.deepEqual(landmarksOn(line, marks).map(m => m.id), ['a', 'b', 'c', 'd']); assert.equal(NEAR_METRES, 75);
});

test('the maps link is a Google Maps direction link', () => {
  assert.equal(mapsLink({ lat: 1, lng: 2 }, null, 'walk'), 'https://www.google.com/maps/dir/?api=1&destination=1%2C2&travelmode=walking');
});

test.after(() => Object.assign(io, real));
