import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { groupPickups, orderStops, io, MAX_ARRIVALS, AT_ONCE } from '../../src/maps/pickups.js';
import { Problem } from '../../../src/wedding.js';
import { fakeGeo, PLACES, at } from './pickups-fakes.js';

let geo; beforeEach(() => { io.geo = geo = fakeGeo(); });
const two = [at('g1', 600, { to: 'Hotel C' }), at('g2', 610, { to: 'Hotel D' })];

test('when Location Service fails, the car keeps its stops in booking order and says so', async () => {
  io.geo = fakeGeo(() => { throw Object.assign(new Error('slow down'), { name: 'ThrottlingException' }); });
  const [car] = await groupPickups(two, { places: PLACES });
  assert.deepEqual(car.stops, ['Hotel C', 'Hotel D']); assert.equal(car.optimized, false); assert.equal(car.failed, 'ThrottlingException');
});
test('an answer that drops or repeats a stop is not trusted', async () => {
  io.geo = fakeGeo(() => ({ OptimizedWaypoints: [{ Id: 'stop1' }, { Id: 'stop1' }] }));
  assert.deepEqual(await orderStops('Station A', ['Hotel C', 'Hotel D'], PLACES), { stops: ['Hotel C', 'Hotel D'], optimized: false });
  io.geo = fakeGeo(() => ({}));
  assert.equal((await orderStops('Station A', ['Hotel C', 'Hotel D'], PLACES)).optimized, false);
});
test('a stop with no marked place is not sent to Location Service', async () => {
  const [car] = await groupPickups([at('g1', 600, { to: 'Somewhere new' })], { places: PLACES });
  assert.equal(geo.asked.length, 0); assert.equal(car.optimized, false); assert.deepEqual(car.stops, ['Somewhere new']);
  await groupPickups([at('g1', 600, { drop: 'Unmarked halt' })], { places: PLACES }); assert.equal(geo.asked.length, 0);
});
test('a malformed position is never sent', async () => {
  await groupPickups([at('g1', 600)], { places: { ...PLACES, venue: [200, 26] } });
  await groupPickups([at('g1', 600)], { places: { ...PLACES, 'Station A': ['80', 26] } });
  assert.equal(geo.asked.length, 0);
});
test('many cars are ordered a few at a time', async () => {
  let open = 0, most = 0;
  io.geo = { async send() { open++; most = Math.max(most, open); await new Promise(r => setTimeout(r, 2)); open--; return { OptimizedWaypoints: [], Distance: 1, Duration: 1 }; } };
  const cars = await groupPickups(Array.from({ length: 20 }, (_, i) => at('g' + i, i * 120)), { places: PLACES });
  assert.equal(cars.length, 20); assert.ok(most <= AT_ONCE, String(most)); assert.ok(cars.every(c => c.optimized));
});
test('bad arrivals are refused with a reason a host can act on', async () => {
  const refused = async (list, opts, message) => assert.rejects(groupPickups(list, opts), e => e instanceof Problem && e.status === 400 && message.test(e.message));
  await refused('nope', {}, /list of arrivals/);
  await refused([null], {}, /needs an id/);
  await refused([at('', 600)], {}, /needs an id/);
  await refused([at('g1', 600, { size: 0 })], {}, /at least one person/);
  await refused([at('g1', 600, { size: 1.5 })], {}, /at least one person/);
  await refused([at('g1', NaN)], {}, /arrival time/);
  await refused([at('g1', 600, { drop: '  ' })], {}, /station or airport/);
  await refused([at('g1', 600), at('g1', 610)], {}, /its own id/);
  await refused([at('g1', 600)], { window: -1 }, /window/);
  await refused(Array.from({ length: MAX_ARRIVALS + 1 }, (_, i) => at('g' + i, i)), {}, /at most/);
});
