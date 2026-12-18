import { PutCommand, DeleteCommand, QueryCommand } from '@aws-sdk/lib-dynamodb';
import { Problem, newId } from '../../../src/wedding.js';
import { ddb, TABLE } from '../store.js';
import { eventTtl } from './facts.js';

export const KEPT_QUESTION_MAX = 300, ASKS_SHOWN = 30;
const ASK_ID = /^\d{13}-[a-z2-9]{6}$/;

export async function saveAsk(eventId, { guestId, channel, reason, question, emergency = false }, now = Date.now()) {
  const id = `${now}-${newId(6)}`, ask = { id, guestId, channel, reason, question: question.slice(0, KEPT_QUESTION_MAX), at: now, ...(emergency && { emergency: true }) };
  await ddb.send(new PutCommand({ TableName: TABLE, Item: { pk: 'W#' + eventId, sk: 'ASK#' + id, ask, ttl: await eventTtl(eventId) } }));
  return id;
}

export async function listAsks(eventId) {
  const r = await ddb.send(new QueryCommand({ TableName: TABLE, ConsistentRead: true, ScanIndexForward: false, Limit: ASKS_SHOWN, KeyConditionExpression: 'pk = :p AND begins_with(sk, :s)', ExpressionAttributeValues: { ':p': 'W#' + eventId, ':s': 'ASK#' } }));
  return r.Items.map(i => i.ask);
}

export async function clearAsk(eventId, askId) {
  if (typeof askId !== 'string' || !ASK_ID.test(askId)) throw new Problem(400, 'Say which question you answered.');
  await ddb.send(new DeleteCommand({ TableName: TABLE, Key: { pk: 'W#' + eventId, sk: 'ASK#' + askId } }));
}
