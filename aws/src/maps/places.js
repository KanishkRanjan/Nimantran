import { GetCommand, QueryCommand, DeleteCommand, TransactWriteCommand } from '@aws-sdk/lib-dynamodb';
import { Problem, newId } from '../../../src/wedding.js';
import { ddb, TABLE } from '../store.js';
import { DEMO_PLACES } from './demo.js';

export const KINDS = ['gate', 'lot', 'landmark'], MAX_PLACES = 60;
const NAME_MAX = 60, NOTE_MAX = 140, ID = /^[a-z0-9-]{1,24}$/;
const NO_EVENT = 'This event isn’t here any more.';
const pk = eventId => 'W#' + eventId, sk = placeId => 'PLACE#' + placeId;

function words(v, what, max, needed) {
  if (v === undefined || v === null || v === '') { if (needed) throw new Problem(400, `Give ${what}.`); return undefined; }
  const both = typeof v === 'string' ? { en: v } : v;
  if (typeof both !== 'object') throw new Problem(400, `Give ${what} as text.`);
  const out = {};
  for (const lang of ['en', 'hi']) {
    const t = both[lang]; if (t === undefined || t === '') continue;
    if (typeof t !== 'string' || !t.trim() || t.length > max) throw new Problem(400, `Give ${what} in up to ${max} letters.`);
    out[lang] = t.trim();
  }
  if (!out.en) throw new Problem(400, `Give ${what} in English.`);
  return out;
}
const coordinate = (v, what, limit) => { if (typeof v !== 'number' || !Number.isFinite(v) || Math.abs(v) > limit) throw new Problem(400, `Give the ${what} as a number.`); return v; };

export function checkPlace(d, others) {
  if (!d || typeof d !== 'object') throw new Problem(400, 'Send a place.');
  if (!KINDS.includes(d.kind)) throw new Problem(400, 'A place is a gate, a lot or a landmark.');
  const id = d.id ?? newId(8); if (typeof id !== 'string' || !ID.test(id)) throw new Problem(400, 'A place id is up to 24 lower-case letters, digits or dashes.');
  const place = { id, kind: d.kind, name: words(d.name, 'a name', NAME_MAX, true), lat: coordinate(d.lat, 'latitude', 90), lng: coordinate(d.lng, 'longitude', 180) };
  const note = words(d.note, 'a note', NOTE_MAX, false); if (note) place.note = note;
  if (d.kind === 'gate') Object.assign(place, { main: !!d.main, stepFree: !!d.stepFree });
  if (d.kind === 'lot') {
    if (!others.some(p => p.kind === 'gate' && p.id === d.gate)) throw new Problem(400, 'Say which marked gate this lot leads to.');
    Object.assign(place, { gate: d.gate, stepFree: !!d.stepFree });
  }
  if (d.kind !== 'gate' && others.some(p => p.kind === 'lot' && p.gate === id)) throw new Problem(409, 'A lot still leads to this gate. Change the lot first.');
  return place;
}

export async function listPlaces(eventId) {
  const out = []; let ExclusiveStartKey;
  do {
    const r = await ddb.send(new QueryCommand({ TableName: TABLE, ConsistentRead: true, KeyConditionExpression: 'pk = :p AND begins_with(sk, :s)', ExpressionAttributeValues: { ':p': pk(eventId), ':s': 'PLACE#' }, ExclusiveStartKey }));
    out.push(...r.Items.map(i => i.place)); ExclusiveStartKey = r.LastEvaluatedKey;
  } while (ExclusiveStartKey);
  return out;
}

async function save(eventId, places) {
  const { Item } = await ddb.send(new GetCommand({ TableName: TABLE, Key: { pk: pk(eventId), sk: 'META' }, ConsistentRead: true }));
  if (!Item?.v) throw new Problem(404, NO_EVENT);
  const alive = { ConditionCheck: { TableName: TABLE, Key: { pk: pk(eventId), sk: 'META' }, ConditionExpression: 'attribute_exists(v)' } };
  try { await ddb.send(new TransactWriteCommand({ TransactItems: [alive, ...places.map(place => ({ Put: { TableName: TABLE, Item: { pk: pk(eventId), sk: sk(place.id), place, ttl: Item.ttl } } }))] })); }
  catch (e) { if (e.name === 'TransactionCanceledException' && e.CancellationReasons?.[0]?.Code === 'ConditionalCheckFailed') throw new Problem(404, NO_EVENT); throw e; }
}

export async function putPlace(eventId, data) {
  const existing = await listPlaces(eventId), others = existing.filter(p => p.id !== data?.id), place = checkPlace(data, others);
  if (others.length >= MAX_PLACES) throw new Problem(409, `An event holds up to ${MAX_PLACES} places.`);
  await save(eventId, [place]);
  return place;
}

export async function removePlace(eventId, placeId) {
  if (typeof placeId !== 'string' || !ID.test(placeId)) throw new Problem(400, 'Say which place to remove.');
  if ((await listPlaces(eventId)).some(p => p.kind === 'lot' && p.gate === placeId)) throw new Problem(409, 'A lot still leads to this gate. Change the lot first.');
  await ddb.send(new DeleteCommand({ TableName: TABLE, Key: { pk: pk(eventId), sk: sk(placeId) } }));
}

export async function loadDemo(eventId) {
  const kept = (await listPlaces(eventId)).filter(p => !DEMO_PLACES.some(d => d.id === p.id));
  if (kept.length + DEMO_PLACES.length > MAX_PLACES) throw new Problem(409, `An event holds up to ${MAX_PLACES} places.`);
  await save(eventId, DEMO_PLACES);
}

export const positions = places => Object.fromEntries(places.map(p => [p.name.en, [p.lng, p.lat]]));
