import { randomUUID } from 'node:crypto';
import { GetCommand, PutCommand, QueryCommand } from '@aws-sdk/lib-dynamodb';
import { ddb, TABLE } from '../store.js';
import { watch as watchRadar } from '../radar/radar.js';
import { score } from '../risk/score.js';
import { BUNDLED } from '../risk/data.js';
import { affected } from '../news/match.js';
import { forRisk } from '../news/state.js';
import { IntakeError } from './invite.js';
import { tripFrom } from './ticket.js';

export const io = { ddb, now: () => Date.now() };
const ID = /^[A-Za-z0-9-]{1,64}$/, DAY_SECONDS = 86400, KEEP_AFTER_DAYS = 7;
const PERSONAL = 'U-';
const need = (ok, message) => { if (!ok) throw new IntakeError('BadInput', message); };

const key = (travellerId, tripId) => ({ pk: 'U#' + travellerId, sk: 'TRIP#' + tripId });
export const radarScope = item => item.eventId ? { eventId: item.eventId, guestId: item.guestId || item.travellerId } : { eventId: PERSONAL + item.travellerId, guestId: item.travellerId };

export async function saveTrip(travellerId, { tripId = randomUUID(), eventId = null, guestId = null, trip, cls, from, to, cityOfEvent = null }) {
  need(ID.test(travellerId || '') && ID.test(tripId), 'travellerId and tripId must be letters, digits or -');
  need(eventId === null || ID.test(eventId), 'eventId must be letters, digits or -');
  need(trip && ['train', 'flight'].includes(trip.mode) && trip.number && trip.dep && trip.arr, 'A trip needs a mode, number, departure and arrival');
  const item = { ...key(travellerId, tripId), kind: 'trip', travellerId, tripId, eventId, guestId, trip, cls: cls || null, from: from || null, to: to || null, cityOfEvent, at: io.now(), ttl: Math.floor(Date.parse(trip.arr + ':00+05:30') / 1000) + KEEP_AFTER_DAYS * DAY_SECONDS };
  await io.ddb.send(new PutCommand({ TableName: TABLE, Item: item }));
  return item;
}

export async function getTrip(travellerId, tripId) {
  const { Item } = await io.ddb.send(new GetCommand({ TableName: TABLE, Key: key(travellerId, tripId), ConsistentRead: true }));
  need(Item, 'There is no such trip.');
  return Item;
}

export async function listTrips(travellerId) {
  const { Items } = await io.ddb.send(new QueryCommand({ TableName: TABLE, ConsistentRead: true, KeyConditionExpression: 'pk = :p AND begins_with(sk, :t)', ExpressionAttributeValues: { ':p': 'U#' + travellerId, ':t': 'TRIP#' } }));
  return Items;
}

export async function tripFromTicket({ travellerId, docId, eventId = null, guestId = null, edits, drop, tripId }) {
  const { Item } = await io.ddb.send(new GetCommand({ TableName: TABLE, Key: { pk: 'U#' + travellerId, sk: 'DOC#' + docId }, ConsistentRead: true }));
  need(Item?.kind === 'ticket' && Item.ticket, 'There is no ticket to use.');
  const t = Item.ticket, trip = tripFrom(t, { edits, drop });
  return saveTrip(travellerId, { tripId, eventId, guestId, trip, from: t.from.value, to: t.to.value });
}

export const radarTrip = item => ({ ...item.trip, ...(item.cls && { cls: item.cls }) });

export const watchTrip = (travellerId, tripId, { target }) => getTrip(travellerId, tripId).then(item => watchRadar({ ...radarScope(item), trip: radarTrip(item) }, { target }));

export const legOf = item => ({ mode: item.trip.mode, number: item.trip.number, dep: item.trip.dep, arr: item.trip.arr, ...(item.from && { from: item.from }), ...(item.to && { to: item.to }) });

export function newsFor(item, stories) {
  const city = item.cityOfEvent || item.to, guest = { id: item.travellerId, city: item.from, rsvp: 'yes', trip: item.trip };
  return forRisk(stories.filter(s => affected(s, { city, guests: [guest] }).length));
}

export async function riskCard(travellerId, tripId, { now = io.now(), data = BUNDLED, stories = [] } = {}) {
  const item = await getTrip(travellerId, tripId);
  return score(legOf(item), { now, data: { ...data, news: stories.length ? newsFor(item, stories) : data.news } });
}
