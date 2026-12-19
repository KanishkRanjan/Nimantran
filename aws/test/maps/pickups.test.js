import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { groupPickups, io, WINDOW } from '../../src/maps/pickups.js';
import { CAR_SEATS } from '../../../web/plan.js';
import { fakeGeo, PLACES, at } from './pickups-fakes.js';

let geo; beforeEach(() => { io.geo = geo = fakeGeo(); });
const riders = car => car.who.map(w => w.id);

test('guests arriving at the same station within an hour of each other share a car', async () => {
  const cars = await groupPickups([at('g1', 600), at('g2', 600 + WINDOW)], { places: PLACES });
  assert.equal(cars.length, 1); assert.deepEqual(riders(cars[0]), ['g1', 'g2']); assert.equal(cars[0].from, 'Station A'); assert.equal(cars[0].load, 4);
});
test('a guest 61 minutes later gets another car', async () => {
  const cars = await groupPickups([at('g1', 600), at('g2', 661)], { places: PLACES });
  assert.deepEqual(cars.map(riders), [['g1'], ['g2']]); assert.deepEqual(cars.map(c => c.no), [1, 2]);
});
test('guests at different stations at the same moment never share a car', async () => {
  const cars = await groupPickups([at('g1', 600), at('g2', 600, { drop: 'Airport B' })], { places: PLACES });
  assert.equal(cars.length, 2); assert.deepEqual(cars.map(c => c.from).sort(), ['Airport B', 'Station A']);
});
test('a car fills to exactly six seats and the seventh person waits for the next one', async () => {
  const full = await groupPickups([at('g1', 600, { size: 4 }), at('g2', 610, { size: 2 })]);
  assert.equal(full.length, 1); assert.equal(full[0].load, CAR_SEATS);
  const over = await groupPickups([at('g1', 600, { size: 4 }), at('g2', 610, { size: 3 })]);
  assert.equal(over.length, 2); assert.ok(over.every(c => c.load <= CAR_SEATS));
});
test('a household bigger than a car is split across cars and nobody is left behind', async () => {
  const cars = await groupPickups([at('g1', 600, { size: 14 })]);
  assert.ok(cars.every(c => c.load <= CAR_SEATS)); assert.equal(cars.reduce((n, c) => n + c.load, 0), 14); assert.equal(cars.length, 3);
});
test('a host can widen or narrow the window', async () => {
  assert.equal((await groupPickups([at('g1', 600), at('g2', 690)], { window: 90 })).length, 1);
  assert.equal((await groupPickups([at('g1', 600), at('g2', 601)], { window: 0 })).length, 2);
});
test('no arrivals means no cars and no calls', async () => {
  assert.deepEqual(await groupPickups([]), []); assert.equal(geo.asked.length, 0);
});
test('each car with several stops is ordered by Location Service', async () => {
  const [car] = await groupPickups([at('g1', 600, { to: 'Hotel C' }), at('g2', 610, { to: 'Hotel D' }), at('g3', 620, { to: 'Hotel C' })], { places: PLACES });
  assert.equal(geo.asked.length, 1);
  const ask = geo.asked[0]; assert.deepEqual(ask.Origin, PLACES['Station A']); assert.equal(ask.TravelMode, 'Car'); assert.equal(ask.OptimizeSequencingFor, 'FastestRoute');
  assert.deepEqual(ask.Waypoints.map(w => w.Position), [PLACES['Hotel C'], PLACES['Hotel D']]); assert.equal(ask.Destination, undefined);
  assert.deepEqual(car.stops, ['Hotel D', 'Hotel C']); assert.equal(car.optimized, true); assert.equal(car.metres, 12000); assert.equal(car.seconds, 1800);
});
test('a car going to one place asks for its distance and time to the venue', async () => {
  const [car] = await groupPickups([at('g1', 600)], { places: PLACES });
  assert.deepEqual(geo.asked[0].Destination, PLACES.venue); assert.equal(geo.asked[0].Waypoints, undefined);
  assert.deepEqual(car.stops, ['venue']); assert.equal(car.optimized, true); assert.equal(car.seconds, 1800);
});
test('cars at different stations are each ordered separately', async () => {
  await groupPickups([at('g1', 600), at('g2', 600, { drop: 'Airport B' })], { places: PLACES });
  assert.deepEqual(geo.asked.map(a => a.Origin).sort(), [PLACES['Airport B'], PLACES['Station A']].sort());
});
