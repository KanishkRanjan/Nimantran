import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bookingOpens, tatkalOpens, chartAt, watchAt, reminders, istMs, istText, watched } from '../../src/radar/rules.js';

const ist = (date, clock) => istText(istMs(date, clock)).slice(0, 16);
const show = ms => istText(ms).slice(0, 16);
const now = istMs('2026-12-18', '12:00');

test('booking opens at 08:00 IST, 60 days before the journey date, not counting that date', () => {
  assert.equal(show(bookingOpens('2027-02-20T07:30')), '2026-12-22T08:00');
  assert.equal(show(bookingOpens('2027-03-01T23:55')), '2026-12-31T08:00');
});
test('the 60 days run across a leap day', () => assert.equal(show(bookingOpens('2028-03-01T10:00')), '2028-01-01T08:00'));

test('Tatkal opens the day before: 10:00 for AC classes, 11:00 for non-AC', () => {
  for (const cls of ['2A', '3A', '3E', 'CC', 'EC']) assert.equal(show(tatkalOpens('2027-02-20T07:30', cls)), '2027-02-19T10:00', cls);
  for (const cls of ['SL', 'FC', '2S']) assert.equal(show(tatkalOpens('2027-02-20T07:30', cls)), '2027-02-19T11:00', cls);
});
test('with no class known, the Tatkal reminder takes the earlier AC time', () => assert.equal(show(tatkalOpens('2027-01-01T18:00')), '2026-12-31T10:00'));

test('the chart is made 8 hours before departure, or at 21:00 the night before for a train leaving from 05:00 to before 14:00', () => {
  assert.equal(show(chartAt('2027-02-20T16:00')), '2027-02-20T08:00');
  assert.equal(show(chartAt('2027-02-20T14:00')), '2027-02-20T06:00');
  assert.equal(show(chartAt('2027-02-20T13:59')), '2027-02-19T21:00');
  assert.equal(show(chartAt('2027-02-20T05:00')), '2027-02-19T21:00');
  assert.equal(show(chartAt('2027-02-20T04:59')), '2027-02-19T20:59');
  assert.equal(show(chartAt('2027-02-20T00:10')), '2027-02-19T16:10');
});
test('the waitlist is checked an hour before the chart', () => assert.equal(show(watchAt('2027-02-20T16:00')), '2027-02-20T07:00'));

test('a train trip gets three reminders at the exact times', () => {
  assert.deepEqual(reminders({ mode: 'train', number: '90101', dep: '2027-02-20T07:30', cls: '3A' }, { now }).map(r => [r.kind, show(r.at)]), [['open', '2026-12-22T08:00'], ['tatkal', '2027-02-19T10:00'], ['chart', '2027-02-19T20:00']]);
});
test('reminders already past are left out', () => {
  assert.deepEqual(reminders({ mode: 'train', number: '90101', dep: '2026-12-20T18:00', cls: 'SL' }, { now }).map(r => [r.kind, show(r.at)]), [['tatkal', '2026-12-19T11:00'], ['chart', '2026-12-20T09:00']]);
  assert.deepEqual(reminders({ mode: 'train', number: '90101', dep: '2026-12-18T20:00' }, { now }), []);
});
test('flights, buses, road trips and trips without a number get no reminders', () => {
  for (const trip of [{ mode: 'flight', number: 'ZZ101', dep: '2027-02-20T07:30' }, { mode: 'bus', number: 'ZB1', dep: '2027-02-20T07:30' }, { mode: 'road', number: '', dep: '2027-02-20T07:30' }, { mode: 'train', number: '', dep: '2027-02-20T07:30' }, null]) {
    assert.equal(watched(trip), false); assert.deepEqual(reminders(trip, { now }), []);
  }
});
test('a malformed departure is refused', () => assert.deepEqual(reminders({ mode: 'train', number: '90101', dep: '20 Feb' }, { now }), []));
test('times are Indian time whatever the server zone', () => assert.equal(ist('2027-02-20', '00:30'), '2027-02-20T00:30'));
