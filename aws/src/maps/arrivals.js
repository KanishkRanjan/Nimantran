import { GetCommand, PutCommand, QueryCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { LocationClient, BatchUpdateDevicePositionCommand, BatchDeleteDevicePositionHistoryCommand, BatchPutGeofenceCommand, BatchDeleteGeofenceCommand } from '@aws-sdk/client-location';
import { EventBridgeClient, PutEventsCommand } from '@aws-sdk/client-eventbridge';
import { Problem, mins } from '../../../src/wedding.js';
import { read, change, ddb, TABLE } from '../store.js';

export const SOURCE = 'nimantran.maps', FENCE_METRES = 100, WALK_METRES = 600, WALK_STEPS = 6, WALK_PAUSE_MS = 1500;
const TEXT_MAX = 40, ACCURACY_MAX = 5000, FENCE_BATCH = 10, IST_MS = 330 * 60000, DAY_MS = 86400000, LONGEST_TRIP_DAYS = 7, METRES_PER_DEGREE = 111320;
const NO_EVENT = 'This event isn’t here any more.';

let clients = {};
export const deps = {
  location: () => clients.location ||= new LocationClient({}),
  bus: () => clients.bus ||= new EventBridgeClient({}),
  pause: ms => new Promise(r => setTimeout(r, ms)),
  tracker: () => process.env.TRACKER,
  fences: () => process.env.FENCES,
};

const pk = eventId => 'W#' + eventId, arrivalKey = guestId => 'ARRIVE#' + guestId;
export const deviceId = (eventId, guestId) => `${eventId}.${guestId}`, fenceId = (eventId, gateId) => `${eventId}.${gateId}`;
const pair = id => typeof id === 'string' && id.includes('.') ? [id.slice(0, id.indexOf('.')), id.slice(id.indexOf('.') + 1)] : [null, null];
export const dayOf = ms => new Date(ms + IST_MS).toISOString().slice(0, 10);

function daysBetween(from, to) {
  const start = Date.parse(from.slice(0, 10)), end = Date.parse(to.slice(0, 10)), out = [];
  if (!(end >= start) || end - start > LONGEST_TRIP_DAYS * DAY_MS) return [from.slice(0, 10)];
  for (let t = start; t <= end; t += DAY_MS) out.push(new Date(t).toISOString().slice(0, 10));
  return out;
}
export const sessionsOf = meta => meta.sessions?.length ? meta.sessions : [{ start: meta.start, place: meta.venue }];

export function travelDays(book, g) {
  const days = new Set(), legs = [g.trip];
  if (g.plan?.option) legs.push(book.store.get('r:' + g.plan.replan)?.options.find(o => o.id === g.plan.option));
  for (const leg of legs) if (leg?.dep && leg?.arr) daysBetween(leg.dep, leg.arr).forEach(d => days.add(d));
  for (const s of sessionsOf(book.meta)) { const day = Date.parse(s.start.slice(0, 10)); days.add(new Date(day - DAY_MS).toISOString().slice(0, 10)); days.add(s.start.slice(0, 10)); }
  return days;
}

export function nextSession(meta, now) {
  const s = sessionsOf(meta).filter(s => mins(s.start) * 60000 >= now).sort((a, b) => a.start.localeCompare(b.start))[0];
  return s ? { start: s.start, name: s.name || null, place: s.place || meta.venue } : null;
}

const facts = (book, g, now) => ({ guestId: g.id, rsvp: g.rsvp, arrived: !!g.arrived, elder: !!g.elder, size: g.size, travelDay: travelDays(book, g).has(dayOf(now)), next: nextSession(book.meta, now) });
const byToken = (eventId, token, now) => read(eventId, b => facts(b, b.byToken(token), now));
const byId = (eventId, guestId, now) => read(eventId, b => facts(b, b.guest(guestId), now), { missing: NO_EVENT });

async function eventTtl(eventId) {
  const { Item } = await ddb.send(new GetCommand({ TableName: TABLE, Key: { pk: pk(eventId), sk: 'META' }, ConsistentRead: true }));
  if (!Item?.v) throw new Problem(404, NO_EVENT);
  return Item.ttl;
}

export async function gates(eventId) {
  const out = []; let ExclusiveStartKey;
  do {
    const r = await ddb.send(new QueryCommand({ TableName: TABLE, ConsistentRead: true, KeyConditionExpression: 'pk = :p AND begins_with(sk, :s)', ExpressionAttributeValues: { ':p': pk(eventId), ':s': 'PLACE#' }, ExclusiveStartKey }));
    out.push(...r.Items.map(i => i.place).filter(p => p?.kind === 'gate')); ExclusiveStartKey = r.LastEvaluatedKey;
  } while (ExclusiveStartKey);
  return out;
}

async function arrival(eventId, guestId) {
  const { Item } = await ddb.send(new GetCommand({ TableName: TABLE, Key: { pk: pk(eventId), sk: arrivalKey(guestId) }, ConsistentRead: true }));
  return Item || {};
}

async function remember(eventId, guestId, fields) {
  const names = {}, values = { ':ttl': await eventTtl(eventId) }, set = ['#ttl = :ttl'], remove = [];
  names['#ttl'] = 'ttl';
  for (const [k, v] of Object.entries(fields)) { names['#' + k] = k; if (v === null) remove.push('#' + k); else { values[':' + k] = v; set.push(`#${k} = :${k}`); } }
  await ddb.send(new UpdateCommand({ TableName: TABLE, Key: { pk: pk(eventId), sk: arrivalKey(guestId) }, UpdateExpression: `SET ${set.join(', ')}${remove.length ? ' REMOVE ' + remove.join(', ') : ''}`, ExpressionAttributeNames: names, ExpressionAttributeValues: values }));
}

function text(v, what) {
  if (v === undefined || v === null || v === '') return null;
  if (typeof v !== 'string' || !v.trim() || v.length > TEXT_MAX) throw new Problem(400, `Give ${what} in up to ${TEXT_MAX} letters.`);
  return v.trim();
}

export async function setWelcome(eventId, data, now = Date.now()) {
  if (!data || typeof data !== 'object' || typeof data.guestId !== 'string') throw new Problem(400, 'Say which guest this is for.');
  await byId(eventId, data.guestId, now);
  await remember(eventId, data.guestId, { table: text(data.table, 'a table'), room: text(data.room, 'a room'), vip: data.vip ? true : null });
  return listArrivals(eventId);
}

export async function listArrivals(eventId) {
  const out = {}; let ExclusiveStartKey;
  do {
    const r = await ddb.send(new QueryCommand({ TableName: TABLE, ConsistentRead: true, KeyConditionExpression: 'pk = :p AND begins_with(sk, :s)', ExpressionAttributeValues: { ':p': pk(eventId), ':s': 'ARRIVE#' }, ExclusiveStartKey }));
    for (const i of r.Items) out[i.sk.slice('ARRIVE#'.length)] = { table: i.table ?? null, room: i.room ?? null, vip: !!i.vip, sharing: !!i.sharing, gate: i.gate ?? null };
    ExclusiveStartKey = r.LastEvaluatedKey;
  } while (ExclusiveStartKey);
  return out;
}

const chunks = list => Array.from({ length: Math.ceil(list.length / FENCE_BATCH) }, (_, i) => list.slice(i * FENCE_BATCH, (i + 1) * FENCE_BATCH));
const refused = r => { if (r.Errors?.length) throw Object.assign(new Error('Amazon Location refused an update'), { name: 'LocationRefused', codes: r.Errors.map(e => e.Error?.Code) }); };

export async function syncFences(eventId) {
  const list = await gates(eventId), want = list.map(g => ({ id: fenceId(eventId, g.id), centre: [g.lng, g.lat] })).sort((a, b) => a.id.localeCompare(b.id));
  const sig = JSON.stringify(want), Key = { pk: pk(eventId), sk: 'FENCES' };
  const { Item } = await ddb.send(new GetCommand({ TableName: TABLE, Key, ConsistentRead: true }));
  if (Item?.sig === sig) return list;
  const CollectionName = deps.fences(), gone = (Item?.ids ?? []).filter(id => !want.some(w => w.id === id));
  for (const batch of chunks(want)) refused(await deps.location().send(new BatchPutGeofenceCommand({ CollectionName, Entries: batch.map(w => ({ GeofenceId: w.id, Geometry: { Circle: { Center: w.centre, Radius: FENCE_METRES } } })) })));
  for (const batch of chunks(gone)) refused(await deps.location().send(new BatchDeleteGeofenceCommand({ CollectionName, GeofenceIds: batch })));
  await ddb.send(new PutCommand({ TableName: TABLE, Item: { ...Key, sig, ids: want.map(w => w.id), ttl: await eventTtl(eventId) } }));
  return list;
}

async function emit(kind, detail) {
  const r = await deps.bus().send(new PutEventsCommand({ Entries: [{ Source: SOURCE, DetailType: kind, Detail: JSON.stringify(detail) }] }));
  if (r.FailedEntryCount) throw Object.assign(new Error('EventBridge refused an event'), { name: 'EventRefused', codes: r.Entries?.map(e => e.ErrorCode).filter(Boolean) });
}

async function track(eventId, guestId, { lat, lng, accuracy, now, simulated }) {
  const update = { DeviceId: deviceId(eventId, guestId), Position: [lng, lat], SampleTime: new Date(now), PositionProperties: { eventId, guestId, ...(simulated && { simulated: 'yes' }) } };
  if (accuracy) update.Accuracy = { Horizontal: accuracy };
  refused(await deps.location().send(new BatchUpdateDevicePositionCommand({ TrackerName: deps.tracker(), Updates: [update] })));
  await emit('guest.location', { eventId, guestId, lat, lng, ...(simulated && { simulated: true }) });
}

const forget = async (eventId, guestId) => refused(await deps.location().send(new BatchDeleteDevicePositionHistoryCommand({ TrackerName: deps.tracker(), DeviceIds: [deviceId(eventId, guestId)] })));

function position(body) {
  const { lat, lng, accuracy } = body ?? {};
  const ok = (v, limit) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= limit;
  if (!ok(lat, 90) || !ok(lng, 180)) throw new Problem(400, 'Send where you are as numbers.');
  return { lat, lng, accuracy: ok(accuracy, ACCURACY_MAX) && accuracy > 0 ? accuracy : undefined };
}

export async function share(eventId, token, body, now = Date.now()) {
  if (body?.stop === true) return stopSharing(eventId, token, now);
  const where = position(body), g = await byToken(eventId, token, now);
  if (g.rsvp !== 'yes') throw new Problem(409, 'Reply to the invitation first.');
  if (g.arrived) throw new Problem(409, 'You’ve reached, so your location isn’t shared any more.');
  if (!g.travelDay) throw new Problem(409, 'Your location is shared only on the days you travel.');
  const item = await arrival(eventId, g.guestId);
  if (!item.sharing) { if (body.consent !== true) throw new Problem(409, 'Agree to share your location first.'); await remember(eventId, g.guestId, { sharing: { since: now } }); }
  await syncFences(eventId);
  await track(eventId, g.guestId, { ...where, now, simulated: false });
  return { sharing: true };
}

export async function stopSharing(eventId, token, now = Date.now()) {
  const g = await byToken(eventId, token, now);
  if ((await arrival(eventId, g.guestId)).sharing) { await remember(eventId, g.guestId, { sharing: null }); await forget(eventId, g.guestId); }
  return { sharing: false };
}

export async function guestArrival(eventId, token, now = Date.now()) {
  const g = await byToken(eventId, token, now), item = await arrival(eventId, g.guestId);
  const out = { arrived: g.arrived, travelDay: g.travelDay && g.rsvp === 'yes' && !g.arrived, sharing: !!item.sharing && !g.arrived };
  if (!g.arrived) return out;
  const gate = item.gate && (await gates(eventId)).find(p => p.id === item.gate);
  return { ...out, gate: gate ? gate.name : null, table: item.table ?? null, room: item.room ?? null, next: g.next };
}

export async function arrive(detail, now = Date.now()) {
  if (detail?.EventType !== 'ENTER') return null;
  const [eventId, guestId] = pair(detail.DeviceId), [fenceEvent, gateId] = pair(detail.GeofenceId);
  if (!eventId || !guestId || fenceEvent !== eventId) return null;
  let g;
  try {
    g = await change(eventId, b => { const g = b.guest(guestId); if (g.arrived || g.rsvp !== 'yes') return null; b.act('guest.arrived', { id: guestId }); return { size: g.size, elder: !!g.elder }; }, { now: () => now, missing: NO_EVENT });
  } catch (e) { if (e instanceof Problem && e.status === 404) return null; throw e; }
  if (!g) return null;
  const item = await arrival(eventId, guestId), gate = (await gates(eventId)).find(p => p.id === gateId), vip = !!item.vip;
  await remember(eventId, guestId, { gate: gateId, sharing: null });
  await forget(eventId, guestId);
  const simulated = detail.PositionProperties?.simulated === 'yes';
  const said = { eventId, guestId, gate: gate?.name.en ?? null, gateId, size: g.size, elder: g.elder, vip, alert: g.elder || vip, ...(simulated && { simulated: true }) };
  await emit('guest.arrived', said);
  return said;
}

export function walkPath(gate, steps = WALK_STEPS, metres = WALK_METRES) {
  const north = metres / METRES_PER_DEGREE;
  return Array.from({ length: steps + 1 }, (_, i) => ({ lat: gate.lat + north * (1 - i / steps), lng: gate.lng }));
}

export async function walk(eventId, data, now = Date.now()) {
  if (!data || typeof data !== 'object' || typeof data.guestId !== 'string') throw new Problem(400, 'Say which guest to walk to the gate.');
  const g = await byId(eventId, data.guestId, now);
  if (g.rsvp !== 'yes') throw new Problem(409, 'Only a guest who is coming can arrive.');
  if (g.arrived) throw new Problem(409, 'They’ve already reached.');
  const list = await syncFences(eventId);
  const gate = list.find(p => p.id === data.gate) ?? list.find(p => p.main) ?? list[0];
  if (!gate) throw new Problem(409, 'Mark a gate first, or load the demo venue.');
  const path = walkPath(gate);
  for (const [i, at] of path.entries()) { if (i) await deps.pause(WALK_PAUSE_MS); await track(eventId, g.guestId, { ...at, now: now + i * WALK_PAUSE_MS, simulated: true }); }
  return { walked: true, gate: gate.id, simulated: true };
}

export async function handler(event) {
  const said = await arrive(event.detail);
  console.log(JSON.stringify({ event: 'geofence', type: event.detail?.EventType, arrived: !!said, alert: !!said?.alert }));
}
