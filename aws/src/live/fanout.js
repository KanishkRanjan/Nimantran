import { isDeepStrictEqual } from 'node:util';
import { QueryCommand, DeleteCommand } from '@aws-sdk/lib-dynamodb';
import { ApiGatewayManagementApiClient, PostToConnectionCommand } from '@aws-sdk/client-apigatewaymanagementapi';
import { ddb, TABLE } from '../store.js';
import { livePk } from './connect.js';

export const NUDGE = Object.freeze({ type: 'book' });
const LANE_SOURCE = 'nimantran.';
const OUTREACH = /^O#([^#]+)#(.+)$/;

let client;
export const deps = { client: () => client ||= new ApiGatewayManagementApiClient({ endpoint: process.env.LIVE_ENDPOINT }) };

const eventIdOf = pk => pk.slice(pk.indexOf('#') + 1);
const isBook = pk => /^[A-Z]#/.test(pk) && !pk.startsWith('L#');

export function fromStream(record) {
  const pk = record.dynamodb?.Keys?.pk?.S, sk = record.dynamodb?.Keys?.sk?.S;
  if (!pk || !sk || !isBook(pk)) return [];
  const eventId = eventIdOf(pk), hosts = message => ({ eventId, to: { role: 'host' }, message });
  if (sk === 'META') return [hosts(NUDGE), { eventId, to: { role: 'guest' }, message: NUDGE }];
  if (sk.startsWith('G#')) return [hosts(NUDGE), { eventId, to: { role: 'guest', shard: sk }, message: NUDGE }];
  if (sk.startsWith('R#')) return [hosts(NUDGE)];
  const outreach = OUTREACH.exec(sk);
  if (outreach) return [hosts({ type: 'outreach', replanId: outreach[1] }), { eventId, to: { role: 'guest', guestId: outreach[2] }, message: NUDGE }];
  return [];
}

export function fromBus(event) {
  const { eventId, ...detail } = event.detail ?? {};
  if (!event.source?.startsWith(LANE_SOURCE) || typeof eventId !== 'string') return [];
  return [{ eventId, to: { role: 'host' }, message: { type: 'event', kind: event['detail-type'], source: event.source, at: event.time, detail } }];
}

const reaches = (to, c) => to.role === c.role && (!to.shard || to.shard === c.shard) && (!to.guestId || to.guestId === c.guestId);

export function recipients(updates, connections) {
  const out = new Map();
  for (const u of updates) {
    for (const c of connections) {
      if (c.eventId !== u.eventId || !reaches(u.to, c)) continue;
      const message = c.role === 'host' ? u.message : NUDGE, list = out.get(c.connectionId) ?? [];
      if (!list.some(m => isDeepStrictEqual(m, message))) list.push(message);
      out.set(c.connectionId, list);
    }
  }
  return [...out].map(([connectionId, messages]) => ({ connectionId, eventId: connections.find(c => c.connectionId === connectionId).eventId, messages }));
}

export async function connections(eventId, now = Date.now()) {
  const found = []; let ExclusiveStartKey;
  do {
    const page = await ddb.send(new QueryCommand({ TableName: TABLE, KeyConditionExpression: 'pk = :p', ExpressionAttributeValues: { ':p': livePk(eventId) }, ExclusiveStartKey }));
    for (const i of page.Items) if (i.ttl > now / 1000) found.push({ eventId, connectionId: i.sk, role: i.role, guestId: i.guestId, shard: i.shard });
    ExclusiveStartKey = page.LastEvaluatedKey;
  } while (ExclusiveStartKey);
  return found;
}

async function deliver({ connectionId, eventId, messages }) {
  for (const message of messages) {
    try {
      await deps.client().send(new PostToConnectionCommand({ ConnectionId: connectionId, Data: JSON.stringify(message) }));
    } catch (e) {
      if (e.name !== 'GoneException') { console.error(JSON.stringify({ error: e.name, status: e.$metadata?.httpStatusCode })); continue; }
      await ddb.send(new DeleteCommand({ TableName: TABLE, Key: { pk: livePk(eventId), sk: connectionId } }));
      return;
    }
  }
}

export async function handler(event) {
  const updates = event.Records ? event.Records.flatMap(fromStream) : fromBus(event);
  const open = (await Promise.all([...new Set(updates.map(u => u.eventId))].map(id => connections(id)))).flat();
  await Promise.all(recipients(updates, open).map(deliver));
  return { batchItemFailures: [] };
}
