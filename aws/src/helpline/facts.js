import { GetCommand, PutCommand, DeleteCommand, QueryCommand } from '@aws-sdk/lib-dynamodb';
import { S3Client, PutObjectCommand, DeleteObjectsCommand } from '@aws-sdk/client-s3';
import { BedrockAgentClient, StartIngestionJobCommand } from '@aws-sdk/client-bedrock-agent';
import { Problem, newId } from '../../../src/wedding.js';
import { ddb, TABLE } from '../store.js';

export const TOPICS = ['schedule', 'venue', 'parking', 'food', 'rooms', 'travel', 'other'], MAX_FACTS = 80, TEXT_MAX = 500;
const NO_EVENT = 'This event isn’t here any more.', ID = /^[a-z0-9-]{1,24}$/;
const SYNC_KEY = { pk: 'HELPLINE', sk: 'SYNC' };

let clients = {};
export const deps = {
  s3: () => clients.s3 ||= new S3Client({}),
  agent: () => clients.agent ||= new BedrockAgentClient({}),
  bucket: () => process.env.HELPLINE_FACTS_BUCKET,
  knowledgeBase: () => process.env.HELPLINE_KB_ID,
  dataSource: () => process.env.HELPLINE_KB_SOURCE_ID,
};

const pk = eventId => 'W#' + eventId, sk = factId => 'KB#' + factId;
export const objectKey = (eventId, factId) => `facts/${eventId}/${factId}.txt`;

function words(v, needed) {
  if (v === undefined || v === null || v === '') { if (needed) throw new Problem(400, 'Write the fact in English.'); return undefined; }
  if (typeof v !== 'string' || !v.trim() || v.length > TEXT_MAX) throw new Problem(400, `Write each fact in up to ${TEXT_MAX} letters.`);
  return v.trim();
}

export function checkFact(d) {
  if (!d || typeof d !== 'object') throw new Problem(400, 'Send a fact.');
  if (!TOPICS.includes(d.topic)) throw new Problem(400, `A fact is about ${TOPICS.join(', ')}.`);
  const id = d.id ?? newId(8); if (typeof id !== 'string' || !ID.test(id)) throw new Problem(400, 'A fact id is up to 24 lower-case letters, digits or dashes.');
  const fact = { id, topic: d.topic, en: words(d.en, true) }, hi = words(d.hi, false); if (hi) fact.hi = hi;
  return fact;
}

export const document = fact => [`Topic: ${fact.topic}`, fact.en, fact.hi].filter(Boolean).join('\n');

export async function listFacts(eventId) {
  const out = []; let ExclusiveStartKey;
  do {
    const r = await ddb.send(new QueryCommand({ TableName: TABLE, ConsistentRead: true, KeyConditionExpression: 'pk = :p AND begins_with(sk, :s)', ExpressionAttributeValues: { ':p': pk(eventId), ':s': 'KB#' }, ExclusiveStartKey }));
    out.push(...r.Items.map(i => i.fact)); ExclusiveStartKey = r.LastEvaluatedKey;
  } while (ExclusiveStartKey);
  return out;
}

export async function eventTtl(eventId) {
  const { Item } = await ddb.send(new GetCommand({ TableName: TABLE, Key: { pk: pk(eventId), sk: 'META' }, ConsistentRead: true }));
  if (!Item?.v) throw new Problem(404, NO_EVENT);
  return Item.ttl;
}

export async function putFact(eventId, data) {
  const fact = checkFact(data), ttl = await eventTtl(eventId), others = (await listFacts(eventId)).filter(f => f.id !== fact.id);
  if (others.length >= MAX_FACTS) throw new Problem(409, `The helpline holds up to ${MAX_FACTS} facts.`);
  const Key = objectKey(eventId, fact.id);
  await deps.s3().send(new PutObjectCommand({ Bucket: deps.bucket(), Key, Body: document(fact), ContentType: 'text/plain; charset=utf-8' }));
  await deps.s3().send(new PutObjectCommand({ Bucket: deps.bucket(), Key: Key + '.metadata.json', Body: JSON.stringify({ metadataAttributes: { eventId, topic: fact.topic } }), ContentType: 'application/json' }));
  await ddb.send(new PutCommand({ TableName: TABLE, Item: { pk: pk(eventId), sk: sk(fact.id), fact, ttl } }));
  await sync();
  return fact;
}

export async function removeFact(eventId, factId) {
  if (typeof factId !== 'string' || !ID.test(factId)) throw new Problem(400, 'Say which fact to remove.');
  await eventTtl(eventId);
  const Key = objectKey(eventId, factId);
  await deps.s3().send(new DeleteObjectsCommand({ Bucket: deps.bucket(), Delete: { Objects: [{ Key }, { Key: Key + '.metadata.json' }], Quiet: true } }));
  await ddb.send(new DeleteCommand({ TableName: TABLE, Key: { pk: pk(eventId), sk: sk(factId) } }));
  await sync();
}

export async function sync() {
  try {
    await deps.agent().send(new StartIngestionJobCommand({ knowledgeBaseId: deps.knowledgeBase(), dataSourceId: deps.dataSource() }));
    await ddb.send(new DeleteCommand({ TableName: TABLE, Key: SYNC_KEY }));
    return 'started';
  } catch (e) {
    if (e.name !== 'ConflictException') throw e;
    await ddb.send(new PutCommand({ TableName: TABLE, Item: { ...SYNC_KEY, pending: true } }));
    return 'pending';
  }
}

export async function catchUp() {
  const { Item } = await ddb.send(new GetCommand({ TableName: TABLE, Key: SYNC_KEY }));
  return Item?.pending ? sync() : 'done';
}
