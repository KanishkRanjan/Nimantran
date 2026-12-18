import { createHash } from 'node:crypto';
import { GetCommand, PutCommand, QueryCommand, ScanCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { PutEventsCommand } from '@aws-sdk/client-eventbridge';
import { TABLE } from '../store.js';
import { io } from './io.js';
import { isOfficial } from './feeds.js';

const CACHE_DAYS = 7, CONFIRMING_OUTLETS = 2;
const pk = eventId => 'E#' + eventId, newsKey = id => 'NEWS#' + id;
const digest = s => createHash('sha256').update(s).digest('hex').slice(0, 24);
export const storyId = url => 's-' + digest(url).slice(0, 16);
const send = c => io.ddb.send(c);

export async function cached(url) { return (await send(new GetCommand({ TableName: TABLE, Key: { pk: 'NEWS', sk: 'URL#' + digest(url) } }))).Item?.story; }
export const remember = (url, story) => send(new PutCommand({ TableName: TABLE, Item: { pk: 'NEWS', sk: 'URL#' + digest(url), story, ttl: Math.floor(io.now() / 1000) + CACHE_DAYS * 86400 } }));

export const eventTtl = async eventId => (await send(new GetCommand({ TableName: TABLE, Key: { pk: pk(eventId), sk: 'META' }, ProjectionExpression: '#t', ExpressionAttributeNames: { '#t': 'ttl' } }))).Item?.ttl;

export async function eventIds() {
  const out = []; let ExclusiveStartKey;
  do {
    const r = await send(new ScanCommand({ TableName: TABLE, FilterExpression: 'sk = :m AND attribute_exists(v) AND #t > :now', ExpressionAttributeNames: { '#t': 'ttl' }, ExpressionAttributeValues: { ':m': 'META', ':now': Math.floor(io.now() / 1000) }, ProjectionExpression: 'pk', ExclusiveStartKey }));
    out.push(...r.Items.map(i => i.pk.slice(2))); ExclusiveStartKey = r.LastEvaluatedKey;
  } while (ExclusiveStartKey);
  return out;
}

async function query(eventId) {
  const out = []; let ExclusiveStartKey;
  do { const r = await send(new QueryCommand({ TableName: TABLE, ConsistentRead: true, KeyConditionExpression: 'pk = :p AND begins_with(sk, :s)', ExpressionAttributeValues: { ':p': pk(eventId), ':s': 'NEWS#' }, ExclusiveStartKey })); out.push(...r.Items); ExclusiveStartKey = r.LastEvaluatedKey; } while (ExclusiveStartKey);
  return out;
}
const shape = i => ({ id: i.sk.slice(5), headline: i.headline, url: i.url, outlet: i.outlet, summary: i.summary, type: i.type, places: i.places, airlines: i.airlines || [], from: i.from, to: i.to, status: i.status, outlets: [...(i.outlets || [])].sort(), guestIds: [...(i.guestIds || [])].sort(), replay: i.replay || null, seen: i.seen });
export const listNews = async eventId => (await query(eventId)).map(shape).sort((a, b) => b.seen - a.seen || a.id.localeCompare(b.id));

export const statusOf = item => item.official || (item.outlets?.size || 0) >= CONFIRMING_OUTLETS ? 'confirmed' : 'reported';

export async function record(eventId, story, guestIds, { ttl, sameStory, replay = null }) {
  const found = (await query(eventId)).map(shape).find(s => sameStory(s, story) && !!s.replay === !!replay);
  if (!found && !guestIds.length) return null;
  const id = found?.id || storyId(story.url), Key = { pk: pk(eventId), sk: newsKey(id) };
  const values = { ':o': new Set([story.outlet]), ...(guestIds.length && { ':g': new Set(guestIds) }), ':h': story.headline, ':u': story.url, ':out': story.outlet, ':sum': story.summary, ':ty': story.type, ':pl': story.places, ':al': story.airlines, ':f': story.from, ':to': story.to, ':r': replay, ':now': io.now(), ':ttl': ttl, ':rep': 'reported', ':off': isOfficial(story.outlet) };
  const { Attributes } = await send(new UpdateCommand({ TableName: TABLE, Key, ReturnValues: 'ALL_NEW',
    UpdateExpression: `ADD outlets :o${guestIds.length ? ', guestIds :g' : ''} SET headline = if_not_exists(headline, :h), #u = if_not_exists(#u, :u), outlet = if_not_exists(outlet, :out), summary = if_not_exists(summary, :sum), #ty = if_not_exists(#ty, :ty), places = if_not_exists(places, :pl), airlines = if_not_exists(airlines, :al), #f = if_not_exists(#f, :f), #to = if_not_exists(#to, :to), replay = if_not_exists(replay, :r), seen = if_not_exists(seen, :now), #ttl = :ttl, #s = if_not_exists(#s, :rep), official = if_not_exists(official, :off)`,
    ExpressionAttributeNames: { '#u': 'url', '#ty': 'type', '#f': 'from', '#to': 'to', '#ttl': 'ttl', '#s': 'status' }, ExpressionAttributeValues: values }));
  const item = isOfficial(story.outlet) && !Attributes.official ? { ...Attributes, official: true } : Attributes;
  if (statusOf(item) === 'confirmed' && item.status !== 'confirmed') return (await send(new UpdateCommand({ TableName: TABLE, Key, ReturnValues: 'ALL_NEW', UpdateExpression: 'SET #s = :c, official = :off', ConditionExpression: 'attribute_exists(pk)', ExpressionAttributeNames: { '#s': 'status' }, ExpressionAttributeValues: { ':c': 'confirmed', ':off': !!item.official } }))).Attributes;
  return item;
}

const needsTelling = i => i.announced !== i.status || [...i.guestIds].some(g => !i.told?.has(g));
export async function announce(eventId, item) {
  if (!needsTelling(item)) return false;
  const s = shape(item), detail = { eventId, guestIds: s.guestIds, story: { id: s.id, headline: s.headline, url: s.url, outlet: s.outlet, summary: s.summary, status: s.status, replay: s.replay } };
  const r = await io.events.send(new PutEventsCommand({ Entries: [{ Source: 'nimantran.news', DetailType: 'news.match', Detail: JSON.stringify(detail) }] }));
  if (r.FailedEntryCount) throw Object.assign(new Error('news.match not sent'), { name: 'PutEventsFailed' });
  await send(new UpdateCommand({ TableName: TABLE, Key: { pk: item.pk, sk: item.sk }, UpdateExpression: 'SET announced = :s ADD told :g', ExpressionAttributeValues: { ':s': s.status, ':g': new Set(s.guestIds) } }));
  return true;
}

const DAY_MS = 86400e3;
export const forRisk = news => news.map(s => ({ headline: s.headline, url: s.url, outlet: s.outlet, status: s.status, places: s.places, at: new Date(Date.parse(s.from + 'T00:00:00+05:30')).toISOString(), days: (Date.parse(s.to) - Date.parse(s.from)) / DAY_MS + 1 }));
