import { test } from 'node:test';
import assert from 'node:assert/strict';
import { travelDesk } from '../../src/maps/pickups.js';
import { Problem } from '../../../src/wedding.js';

const guest = (id, city, size, arr, more = {}) => ({ id, city, size, trip: arr && { mode: 'train', arr, drop: 'Station' }, ...more });

test('the travel desk groups guests by the city they travel from, biggest city first', () => {
  const desk = travelDesk([guest('a', 'Kanpur', 2, '2026-12-20T09:00'), guest('b', 'Agra', 5, '2026-12-20T08:00'), guest('c', 'Kanpur', 1, '2026-12-20T07:00')]);
  assert.deepEqual(desk.map(d => [d.city, d.households, d.people]), [['Agra', 1, 5], ['Kanpur', 2, 3]]);
  assert.deepEqual(desk[1].guests.map(g => g.id), ['c', 'a']);
});
test('the same city typed differently is one group', () => {
  const desk = travelDesk([guest('a', 'Kanpur', 2), guest('b', ' kanpur  ', 2), guest('c', 'KANPUR', 1)]);
  assert.equal(desk.length, 1); assert.equal(desk[0].city, 'Kanpur'); assert.equal(desk[0].people, 5);
});
test('guests with no city are listed last, not lost', () => {
  const desk = travelDesk([guest('a', '', 3), guest('b', 'Agra', 1), guest('c', undefined, 2)]);
  assert.deepEqual(desk.map(d => d.city), ['Agra', null]); assert.equal(desk[1].households, 2);
});
test('equal cities are sorted by name, and guests without a trip come after those with one', () => {
  const desk = travelDesk([guest('z', 'Meerut', 2), guest('y', 'Meerut', 1, '2026-12-20T10:00'), guest('x', 'Aligarh', 3)]);
  assert.deepEqual(desk.map(d => d.city), ['Aligarh', 'Meerut']); assert.deepEqual(desk[1].guests.map(g => g.id), ['y', 'z']);
});
test('each guest shows the cars picking them up, and nothing personal beyond their trip', () => {
  const cars = [{ no: 1, who: [{ id: 'a', size: 6 }] }, { no: 2, who: [{ id: 'a', size: 2 }, { id: 'b', size: 1 }] }];
  const desk = travelDesk([guest('a', 'Agra', 8, '2026-12-20T09:00', { name: 'Fictional Guest', phone: '919876543210' }), guest('b', 'Agra', 1, '2026-12-20T09:10')], cars);
  assert.deepEqual(desk[0].guests[0], { id: 'a', size: 8, mode: 'train', arr: '2026-12-20T09:00', drop: 'Station', cars: [1, 2] });
  assert.deepEqual(desk[0].guests[1].cars, [2]); assert.ok(!JSON.stringify(desk).includes('9876543210'));
});
test('an empty guest list gives an empty desk, and a non-list is refused', () => {
  assert.deepEqual(travelDesk([]), []);
  assert.throws(() => travelDesk(null), e => e instanceof Problem && e.status === 400);
});
