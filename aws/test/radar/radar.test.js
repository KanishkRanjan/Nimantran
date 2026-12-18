import '../core/setup.js';
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { GetCommand } from '@aws-sdk/lib-dynamodb';
import { io, watch, fire, handler, scheduleName, SOURCE } from '../../src/radar/radar.js';
import * as feed from '../../src/radar/feed.js';
import { istMs } from '../../src/radar/rules.js';
import { ddb, TABLE } from '../../src/store.js';
import { fakeScheduler, fakeEvents, fakeScore, target } from './fakes.js';

const NOW = istMs('2026-12-18', '12:00');
const stuck = { mode: 'train', number: '90101', dep: '2027-02-20T07:30', cls: '3A' };
const clears = { ...stuck, number: '90102' };
let n = 0, eventId, guestId;

beforeEach(() => {
  eventId = 'ev' + ++n; guestId = 'gu' + n;
  Object.assign(io, { now: () => NOW, feed, score: fakeScore({ '90201': 20, '90202': 70, ZB301: 45, ZZ401: 20 }) });
  io.scheduler = fakeScheduler(); io.events = fakeEvents();
});
const state = async (trip, kind) => (await ddb.send(new GetCommand({ TableName: TABLE, Key: { pk: 'W#' + eventId, sk: `RAD#${guestId}#train|${trip.number}|${trip.dep.slice(0, 10)}#${kind}` }, ConsistentRead: true }))).Item;

test('given a trip and a fixed clock, exactly these schedules are created in EventBridge Scheduler', async () => {
  await watch({ eventId, guestId, trip: { ...stuck, arr: '2027-02-20T19:00', drop: 'Station' } }, { target });
  const leg = { mode: 'train', number: '90101', dep: '2027-02-20T07:30', cls: '3A' };
  assert.deepEqual(io.scheduler.calls, ['open', 'tatkal', 'chart'].map((kind, i) => ({
    Name: scheduleName(eventId, guestId, stuck, kind), GroupName: 'radar-group',
    ScheduleExpression: ['at(2026-12-22T08:00:00)', 'at(2027-02-19T10:00:00)', 'at(2027-02-19T20:00:00)'][i], ScheduleExpressionTimezone: 'Asia/Kolkata',
    FlexibleTimeWindow: { Mode: 'OFF' }, ActionAfterCompletion: 'DELETE',
    Target: { Arn: target.arn, RoleArn: target.roleArn, Input: JSON.stringify({ fire: { eventId, guestId, kind, trip: leg } }) }
  })));
  for (const kind of ['open', 'tatkal', 'chart']) assert.equal((await state(stuck, kind)).state, 'scheduled');
});
test('schedule names fit Scheduler’s limits and hold no ids in the clear', () => {
  const name = scheduleName(eventId, guestId, stuck, 'tatkal');
  assert.match(name, /^rad-tatkal-[0-9a-f]{24}$/); assert.ok(name.length <= 64); assert.ok(!name.includes(guestId));
});
test('watching the same trip twice creates nothing new and fails nothing', async () => {
  await watch({ eventId, guestId, trip: stuck }, { target }); const again = await watch({ eventId, guestId, trip: stuck }, { target });
  assert.equal(io.scheduler.made.size, 3); assert.equal(again.length, 3);
});
test('a flight gets no booking reminders', async () => {
  assert.deepEqual(await watch({ eventId, guestId, trip: { mode: 'flight', number: 'ZZ101', dep: '2027-02-20T07:30' } }, { target }), []); assert.equal(io.scheduler.calls.length, 0);
});
test('a Scheduler failure stops before anything is recorded for that reminder', async () => {
  io.scheduler = { async send() { throw Object.assign(new Error('x'), { name: 'ThrottlingException' }); } };
  await assert.rejects(watch({ eventId, guestId, trip: stuck }, { target }), { name: 'ThrottlingException' }); assert.equal(await state(stuck, 'open'), undefined);
});

test('booking-open reminder emits radar.due on the default bus with ids only', async () => {
  assert.deepEqual(await fire({ eventId, guestId, kind: 'open', trip: stuck }), ['radar.due']);
  assert.deepEqual(io.events.sent, [{ source: SOURCE, bus: 'default', type: 'radar.due', detail: { eventId, guestIds: [guestId], id: scheduleName(eventId, guestId, stuck, 'open'), kind: 'open' } }]);
  assert.equal((await state(stuck, 'open')).state, 'sent');
});
test('Tatkal reminder says a waitlisted ticket is worth a Tatkal backup, and is skipped once confirmed', async () => {
  await fire({ eventId, guestId, kind: 'tatkal', trip: stuck });
  assert.deepEqual(io.events.sent.map(e => [e.type, e.detail.waitlisted, e.detail.simulated]), [['radar.due', true, true]]);
  assert.deepEqual(await fire({ eventId, guestId, kind: 'tatkal', trip: clears }), []); assert.equal(io.events.sent.length, 1);
});
test('a simulated waitlist that does not clear by the chart emits radar.waitlist.stuck, then radar.planb with ranked alternatives', async () => {
  assert.deepEqual(await fire({ eventId, guestId, kind: 'chart', trip: stuck }), ['radar.waitlist.stuck', 'radar.planb']);
  const [s, p] = io.events.sent;
  assert.deepEqual(s.detail, { eventId, guestIds: [guestId], id: scheduleName(eventId, guestId, stuck, 'chart'), chartAt: '2027-02-19T21:00:00', simulated: true });
  assert.deepEqual(p.detail.alternatives.map(a => [a.rank, a.number, a.score, a.band]), [[1, 'ZZ401', 20, 'low'], [2, '90201', 20, 'low'], [3, 'ZB301', 45, 'medium'], [4, '90202', 70, 'high']]);
  assert.ok(p.detail.alternatives.every(a => a.simulated && a.sources.length && a.reasons.length)); assert.equal(p.detail.simulated, true);
});
test('ranking passes the clock to the scorer and keeps the R05 shape', async () => {
  const seen = []; io.score = async (leg, opts) => { seen.push([leg.number, opts.now]); return { score: 10, band: 'low', reasons: ['r'], sources: [] }; };
  await fire({ eventId, guestId, kind: 'chart', trip: stuck }); assert.deepEqual(seen.map(s => s[1]), [NOW, NOW, NOW, NOW]);
});
test('without a scorer, plan B is ranked by earliest arrival and shows no score', async () => {
  io.score = null; await fire({ eventId, guestId, kind: 'chart', trip: stuck });
  const alts = io.events.sent[1].detail.alternatives; assert.deepEqual(alts.map(a => a.number), ['ZZ401', '90201', '90202', 'ZB301']); assert.ok(alts.every(a => a.score === undefined));
});
test('a ticket that cleared, is RAC or unknown to the feed triggers no plan B', async () => {
  for (const number of ['90102', '90103', '99999']) assert.deepEqual(await fire({ eventId, guestId, kind: 'chart', trip: { ...stuck, number } }), []);
  assert.equal(io.events.sent.length, 0);
});
test('a reminder that fires twice is sent once', async () => {
  await fire({ eventId, guestId, kind: 'chart', trip: stuck }); assert.deepEqual(await fire({ eventId, guestId, kind: 'chart', trip: stuck }), []); assert.equal(io.events.sent.length, 2);
});
test('if EventBridge fails between stuck and plan B, nothing is marked sent and a retry delivers plan B', async () => {
  io.events = fakeEvents({ failOn: 'radar.planb' });
  await assert.rejects(fire({ eventId, guestId, kind: 'chart', trip: stuck }), { name: 'ServiceUnavailable' }); assert.equal(await state(stuck, 'chart'), undefined);
  const before = io.events.sent; io.events = fakeEvents(); await fire({ eventId, guestId, kind: 'chart', trip: stuck });
  assert.deepEqual([...before, ...io.events.sent].map(e => e.type), ['radar.waitlist.stuck', 'radar.waitlist.stuck', 'radar.planb']);
  assert.ok(io.events.sent.every(e => e.detail.id === scheduleName(eventId, guestId, stuck, 'chart')));
});
test('a rejected event entry is an error, not a silent success', async () => {
  io.events = { async send() { return { FailedEntryCount: 1 }; } };
  await assert.rejects(fire({ eventId, guestId, kind: 'open', trip: stuck }), /RadarEmitFailed/);
});
test('the radar never sends a guest’s own trip, name or phone in an event', async () => {
  await fire({ eventId, guestId, kind: 'chart', trip: stuck }); await fire({ eventId, guestId, kind: 'open', trip: stuck });
  for (const e of io.events.sent) { const text = JSON.stringify(e.detail); assert.ok(!text.includes('90101') && !text.includes('2027-02-20T07:30'), e.type); }
});
test('the handler schedules with its own ARN as the target, fires from a schedule, and refuses anything else', async () => {
  process.env.RADAR_ROLE_ARN = target.roleArn; process.env.RADAR_GROUP = 'radar-group';
  await handler({ watch: { eventId, guestId, trip: stuck } }, { invokedFunctionArn: target.arn });
  assert.ok(io.scheduler.calls.every(c => c.Target.Arn === target.arn && c.Target.RoleArn === target.roleArn && c.GroupName === 'radar-group'));
  assert.deepEqual(await handler(JSON.parse(io.scheduler.calls[0].Target.Input), {}), ['radar.due']);
  for (const bad of [{}, { fire: { eventId, guestId, kind: 'book', trip: stuck } }, { fire: { guestId, kind: 'open', trip: stuck } }, { watch: { eventId, trip: stuck } }]) await assert.rejects(handler(bad, {}), /RadarInputMissing/);
});
test('the simulated feed labels every answer as simulated', () => {
  assert.deepEqual(feed.status(stuck), { state: 'WL', position: 14, simulated: true, source: 'Simulated waitlist feed' });
  assert.ok(feed.alternatives(stuck).every(a => a.simulated && a.dep > stuck.dep && a.arr > a.dep));
});
