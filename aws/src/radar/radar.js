import { createHash } from 'node:crypto';
import { SchedulerClient, CreateScheduleCommand } from '@aws-sdk/client-scheduler';
import { EventBridgeClient, PutEventsCommand } from '@aws-sdk/client-eventbridge';
import { GetCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { ddb, TABLE } from '../store.js';
import { reminders, istText, chartAt, watched, KINDS } from './rules.js';
import * as simulatedFeed from './feed.js';

export const SOURCE = 'nimantran.radar', BUS = 'default', ZONE = 'Asia/Kolkata';
const KEEP_DAYS = 90, DAY_SECONDS = 86_400, NAME_HASH = 24;

let scheduler, events;
export const io = {
  ddb, feed: simulatedFeed, score: null, now: () => Date.now(),
  get scheduler() { return scheduler ||= new SchedulerClient({}); }, set scheduler(v) { scheduler = v; },
  get events() { return events ||= new EventBridgeClient({}); }, set events(v) { events = v; }
};

const tripId = trip => `${trip.mode}|${trip.number}|${trip.dep.slice(0, 10)}`;
const key = (eventId, guestId, trip, kind) => ({ pk: 'W#' + eventId, sk: `RAD#${guestId}#${tripId(trip)}#${kind}` });
const ttlOf = trip => Math.floor(Date.parse(trip.dep + ':00+05:30') / 1000) + KEEP_DAYS * DAY_SECONDS;
export const scheduleName = (eventId, guestId, trip, kind) => `rad-${kind}-` + createHash('sha256').update([eventId, guestId, tripId(trip), kind].join('|')).digest('hex').slice(0, NAME_HASH);
const legOf = ({ mode, number, dep, cls }) => ({ mode, number, dep, ...(cls && { cls }) });

function need(input) {
  const { eventId, guestId, trip } = input || {};
  if (typeof eventId !== 'string' || !eventId || typeof guestId !== 'string' || !guestId) throw new Error('RadarInputMissing');
  return { eventId, guestId, trip };
}

async function remember(eventId, guestId, trip, kind, at, name) {
  await io.ddb.send(new UpdateCommand({
    TableName: TABLE, Key: key(eventId, guestId, trip, kind),
    UpdateExpression: 'SET #s = if_not_exists(#s, :s), #at = :at, #n = :n, #ttl = :ttl',
    ExpressionAttributeNames: { '#s': 'state', '#at': 'at', '#n': 'schedule', '#ttl': 'ttl' },
    ExpressionAttributeValues: { ':s': 'scheduled', ':at': at, ':n': name, ':ttl': ttlOf(trip) }
  }));
}

export async function watch(input, { target }) {
  const { eventId, guestId, trip } = need(input);
  const due = reminders(trip, { now: io.now() }), made = [];
  for (const { kind, at } of due) {
    const name = scheduleName(eventId, guestId, trip, kind);
    try {
      await io.scheduler.send(new CreateScheduleCommand({
        Name: name, GroupName: target.group, ScheduleExpression: `at(${istText(at)})`, ScheduleExpressionTimezone: ZONE,
        FlexibleTimeWindow: { Mode: 'OFF' }, ActionAfterCompletion: 'DELETE',
        Target: { Arn: target.arn, RoleArn: target.roleArn, Input: JSON.stringify({ fire: { eventId, guestId, kind, trip: legOf(trip) } }) }
      }));
    } catch (e) { if (e.name !== 'ConflictException') throw e; }
    await remember(eventId, guestId, trip, kind, at, name);
    made.push({ kind, at: istText(at), name });
  }
  return made;
}

export async function rank(legs, { now }) {
  const scored = await Promise.all(legs.map(async leg => ({ leg, risk: io.score ? await io.score(leg, { now }) : null })));
  const riskOf = s => s.risk?.score ?? Infinity;
  scored.sort((a, b) => riskOf(a) - riskOf(b) || a.leg.arr.localeCompare(b.leg.arr));
  return scored.map(({ leg, risk }, i) => ({ rank: i + 1, ...leg, ...(risk && { score: risk.score, band: risk.band, reasons: risk.reasons, sources: risk.sources }) }));
}

async function emit(type, detail) {
  const out = await io.events.send(new PutEventsCommand({ Entries: [{ Source: SOURCE, DetailType: type, EventBusName: BUS, Detail: JSON.stringify(detail) }] }));
  if (out.FailedEntryCount) throw new Error('RadarEmitFailed');
}

async function decide(kind, base, trip) {
  if (kind === 'open') return [['radar.due', { ...base, kind }]];
  const ticket = io.feed.status(trip);
  if (kind === 'tatkal') return ticket.state === 'CNF' ? [] : [['radar.due', { ...base, kind, waitlisted: ticket.state === 'WL', simulated: true }]];
  if (ticket.state !== 'WL') return [];
  const alternatives = await rank(io.feed.alternatives(trip), { now: io.now() });
  return [['radar.waitlist.stuck', { ...base, chartAt: istText(chartAt(trip.dep)), simulated: true }], ['radar.planb', { ...base, alternatives, simulated: true }]];
}

export async function fire(input) {
  const { eventId, guestId, trip } = need(input), kind = input.kind;
  if (!KINDS.includes(kind) || !watched(trip)) throw new Error('RadarInputMissing');
  const Key = key(eventId, guestId, trip, kind);
  const seen = (await io.ddb.send(new GetCommand({ TableName: TABLE, Key, ConsistentRead: true }))).Item;
  if (seen?.state === 'sent') return [];
  const base = { eventId, guestIds: [guestId], id: scheduleName(eventId, guestId, trip, kind) };
  const sent = await decide(kind, base, trip);
  for (const [type, detail] of sent) await emit(type, detail);
  await io.ddb.send(new UpdateCommand({ TableName: TABLE, Key, UpdateExpression: 'SET #s = :sent, #ttl = :ttl', ExpressionAttributeNames: { '#s': 'state', '#ttl': 'ttl' }, ExpressionAttributeValues: { ':sent': 'sent', ':ttl': ttlOf(trip) } }));
  return sent.map(([type]) => type);
}

export async function handler(event, context) {
  if (event?.watch) return watch(event.watch, { target: { arn: context.invokedFunctionArn, roleArn: process.env.RADAR_ROLE_ARN, group: process.env.RADAR_GROUP } });
  if (event?.fire) return fire(event.fire);
  throw new Error('RadarInputMissing');
}
