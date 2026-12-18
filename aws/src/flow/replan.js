import { EventBridgeClient, PutEventsCommand } from '@aws-sdk/client-eventbridge';
import { PutCommand } from '@aws-sdk/lib-dynamodb';
import { mins, tripKey } from '../../../src/wedding.js';
import { ddb, TABLE, read, change } from '../store.js';
import * as simulatedFeed from '../radar/feed.js';

export const SOURCE = 'nimantran.flow', BUS = 'default', CALL_PURPOSE = 'plan', SIMULATED_TAG = ' (simulated)';
export const TRIGGERS = ['radar.planb', 'news.match', 'replan.simulated'];
const DROP = { flight: 'Airport', train: 'Station', bus: 'Bus stand' };
const MAX_OPTIONS = 12, DAY = 86_400;

let events;
export const io = {
  ddb, read, change, alternatives: simulatedFeed.alternatives, now: () => Date.now(), movePickup: null,
  get events() { return events ||= new EventBridgeClient({}); }, set events(v) { events = v; }
};

const pk = eventId => 'W#' + eventId;
const ttlOf = () => Math.floor(io.now() / 1000) + 120 * DAY;

async function emit(type, detail) {
  const out = await io.events.send(new PutEventsCommand({ Entries: [{ Source: SOURCE, DetailType: type, EventBusName: BUS, Detail: JSON.stringify(detail) }] }));
  if (out?.FailedEntryCount) throw new Error(`${type} was not accepted`);
}

export function optionsFor(alternatives, trip, seats, simulated) {
  return alternatives.slice(0, MAX_OPTIONS).map(a => ({
    label: `${a.mode} ${a.number}${simulated || a.simulated ? SIMULATED_TAG : ''}`, mode: a.mode, number: a.number, dep: a.dep, arr: a.arr,
    drop: a.drop || DROP[a.mode] || trip.drop, seats, changes: 0
  }));
}

async function claimTrigger(eventId, id, replanId) {
  try {
    await io.ddb.send(new PutCommand({ TableName: TABLE, Item: { pk: pk(eventId), sk: 'TRG#' + id, replanId, ttl: ttlOf() }, ConditionExpression: 'attribute_not_exists(pk)' }));
    return true;
  } catch (e) { if (e.name === 'ConditionalCheckFailedException') return false; throw e; }
}

export async function draft({ eventId, guestIds = [], alternatives, simulated = false, id }) {
  const target = await io.read(eventId, b => {
    const guests = b.guests().filter(g => guestIds.includes(g.id) && g.rsvp === 'yes' && !g.arrived && tripKey(g.trip));
    const first = guests[0]; if (!first) return null;
    const key = tripKey(first.trip), same = b.guests().filter(g => g.rsvp === 'yes' && !g.arrived && tripKey(g.trip) === key);
    return { key, trip: first.trip, seats: Math.max(1, same.reduce((n, g) => n + g.size, 0)) };
  }).catch(e => { if (e.status === 404) return null; throw e; });
  if (!target) return 'nobody affected';
  const options = optionsFor(alternatives?.length ? alternatives : io.alternatives(target.trip), target.trip, target.seats, simulated);
  let replanId;
  try {
    await io.change(eventId, b => { b.act('replan.draft', { key: target.key, options }); replanId = b.replans().find(r => r.status === 'draft')?.id; });
  } catch (e) { if (e.status === 409) return 'nobody affected'; throw e; }
  if (!await claimTrigger(eventId, id, replanId)) {
    await io.change(eventId, b => { const r = replanId && b.replans().find(x => x.id === replanId); if (r?.status === 'draft') b.act('replan.discard', { id: replanId }); }).catch(() => {});
    return 'already handled';
  }
  await emit('host.alert', { eventId, id: `${id}-draft`, kind: 'replan.drafted', replanId, guestIds: guestIds.slice(), simulated });
  return 'drafted';
}

export async function onDisruption(message) {
  const detail = message.detail || {}, type = message['detail-type'];
  if (!TRIGGERS.includes(type) || !detail.eventId) return 'ignored';
  const simulated = type === 'replan.simulated' || detail.simulated === true;
  return draft({ eventId: detail.eventId, guestIds: detail.guestIds, alternatives: type === 'news.match' ? undefined : detail.alternatives, simulated, id: detail.id || message.id || `${type}-${detail.eventId}` });
}

async function moveDefault({ eventId, guestId, replanId, option, size, ttl }) {
  await io.ddb.send(new PutCommand({ TableName: TABLE, Item: { pk: pk(eventId), sk: `PICK#${guestId}`, replanId, option: option.id, arr: option.arr, drop: option.drop, size, state: 'moved', movedAt: io.now(), ttl } }));
}

export async function afterApproval({ eventId, replanId, ttl }) {
  const book = await io.read(eventId, b => {
    const r = b.replans().find(x => x.id === replanId); if (!r || r.status !== 'approved') return null;
    return { start: b.meta.start, guests: b.guests().filter(g => g.plan?.replan === replanId && g.plan.option).map(g => ({ id: g.id, size: g.size, option: r.options.find(o => o.id === g.plan.option) })).filter(g => g.option) };
  }).catch(e => { if (e.status === 404) return null; throw e; });
  if (!book) return { moved: 0, offered: 0, late: 0 };
  const done = { moved: 0, offered: 0, late: 0 }, move = io.movePickup || moveDefault, expires = ttl || ttlOf();
  for (const g of book.guests) {
    await move({ eventId, guestId: g.id, replanId, option: g.option, size: g.size, ttl: expires }); done.moved++;
    await emit('replan.call.offered', { eventId, id: `${replanId}-${g.id}-call`, guestId: g.id, replanId, purpose: CALL_PURPOSE }); done.offered++;
    if (mins(g.option.arr) > mins(book.start)) {
      await emit('host.alert', { eventId, id: `${replanId}-${g.id}-late`, kind: 'late.arrival', guestId: g.id, replanId, arr: g.option.arr, sessionStart: book.start });
      done.late++;
    }
  }
  return done;
}

export async function handler(event) {
  if (event.Records) {
    const batchItemFailures = [];
    for (const { eventName, dynamodb: d } of event.Records) {
      const item = d.NewImage; if (eventName === 'REMOVE' || !item?.sk?.S.startsWith('OUT#') || item.type?.S !== 'replan.approved') continue;
      try { console.log(JSON.stringify({ replan: await afterApproval({ eventId: item.weddingId.S, replanId: item.replanId.S, ttl: Number(item.ttl?.N) }), eventId: item.weddingId.S })); } catch (e) {
        console.error(JSON.stringify({ replan: 'after approval failed', eventId: item.weddingId.S, error: e.name }));
        batchItemFailures.push({ itemIdentifier: d.SequenceNumber }); break;
      }
    }
    return { batchItemFailures };
  }
  return onDisruption(event);
}
