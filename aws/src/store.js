// Keeps each wedding's book in DynamoDB. Book wants a small synchronous store, so a change loads the
// whole wedding into memory, runs there, and commits only what moved in one transaction.
import { isDeepStrictEqual } from 'node:util';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, GetCommand, PutCommand, UpdateCommand, DeleteCommand, QueryCommand, BatchWriteCommand, TransactWriteCommand } from '@aws-sdk/lib-dynamodb';
import { Book, Problem, newId, hash, mins } from '../../src/wedding.js';

const KEEP_DAYS = 90, SHARDS = 32, TRIES = 15;
// Moving the ceremony rewrites every item to reset its erase date. This cap keeps that inside DynamoDB's 100 items per transaction.
const MAX_REPLANS = 60;

// A local database never sees real credentials.
const local = process.env.DDB_ENDPOINT && { endpoint: process.env.DDB_ENDPOINT, region: 'us-east-1', credentials: { accessKeyId: 'local', secretAccessKey: 'local' } };
export const ddb = DynamoDBDocumentClient.from(new DynamoDBClient(local || {}), { marshallOptions: { removeUndefinedValues: true } });
export const TABLE = process.env.TABLE || 'nimantran';

const pk = id => 'W#' + id, replanKey = id => 'R#' + id;
const ttlOf = meta => mins(meta.start) * 60 + KEEP_DAYS * 86400;
export const shard = guestId => { let h = 2166136261; for (const c of guestId) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return 'G#' + String(h % SHARDS).padStart(2, '0'); };
const pause = n => new Promise(r => setTimeout(r, Math.random() * Math.min(1000, 25 * 2 ** n)));

const BUSY = ['ConditionalCheckFailed', 'TransactionConflict', 'ThrottlingError', 'ProvisionedThroughputExceeded'];
const lostRace = e => e.name === 'TransactionCanceledException' && (e.CancellationReasons || []).some(r => BUSY.includes(r.Code)) && e.CancellationReasons.every(r => !r.Code || r.Code === 'None' || BUSY.includes(r.Code));
// Single writes are refused while a transaction holds the same item. Waiting a moment is enough.
async function patient(command) { for (let n = 0; ; n++) try { return await ddb.send(command); } catch (e) { if (e.name !== 'TransactionConflictException' || n >= TRIES) throw e; await pause(n); } }

async function* items(weddingId, prefix, extra) {
  let ExclusiveStartKey;
  do {
    const r = await ddb.send(new QueryCommand({ TableName: TABLE, ConsistentRead: true, KeyConditionExpression: prefix ? 'pk = :p AND begins_with(sk, :s)' : 'pk = :p', ExpressionAttributeValues: { ':p': pk(weddingId), ...(prefix && { ':s': prefix }) }, ExclusiveStartKey, ...extra }));
    yield* r.Items; ExclusiveStartKey = r.LastEvaluatedKey;
  } while (ExclusiveStartKey);
}

// DynamoDB forgets the order of map keys, but Book compares trips and seat plans as JSON text. Put the order back.
const orderGuest = g => { if (g.trip) { const { mode, number, dep, arr, drop } = g.trip; g.trip = { mode, number, dep, arr, drop }; } return g; };
const orderReplan = r => { r.assign = Object.fromEntries(r.affected.map(id => [id, r.assign[id]])); return r; };

async function getMeta(weddingId) {
  const { Item } = await ddb.send(new GetCommand({ TableName: TABLE, Key: { pk: pk(weddingId), sk: 'META' }, ConsistentRead: true }));
  return Item && !Item.gone && Item.ttl > Date.now() / 1000 ? Item : null; // DynamoDB can take days to clear expired items
}

// META is read first. If its version is still the same afterwards, nothing changed while the rest was loading.
async function load(weddingId, missing = 'This book isn’t here any more.') {
  const meta = await getMeta(weddingId); if (!meta) throw new Problem(404, missing);
  const map = new Map([['meta', meta.data]]);
  await Promise.all([
    (async () => { for await (const i of items(weddingId, 'G#')) for (const g of Object.values(i.data)) map.set('g:' + g.id, orderGuest(g)); })(),
    (async () => { for await (const i of items(weddingId, 'R#')) map.set('r:' + i.data.id, orderReplan(i.data)); })()
  ]);
  return { v: meta.v, map };
}
const steady = async (weddingId, v) => (await getMeta(weddingId))?.v === v;
const busy = () => new Problem(503, 'Lots of people are changing this book right now. Try again in a moment.');

// Hands out copies, like the Cloudflare store, so nothing changes unless it is put back.
const memory = map => ({
  get: k => structuredClone(map.get(k)), put: (k, v) => void map.set(k, structuredClone(v)), delete: k => map.delete(k),
  list: prefix => [...map.keys()].filter(k => k.startsWith(prefix)).sort().map(k => structuredClone(map.get(k)))
});

function writes(weddingId, v, before, after) {
  const meta = after.get('meta'), ttl = ttlOf(meta), moved = ttl !== ttlOf(before.get('meta'));
  const item = (sk, data) => ({ TableName: TABLE, Item: { pk: pk(weddingId), sk, data, ttl } });
  const changed = [...new Set([...before.keys(), ...after.keys()])].filter(k => k !== 'meta' && !isDeepStrictEqual(before.get(k), after.get(k)));
  if (!changed.length && isDeepStrictEqual(before.get('meta'), meta)) return null;
  const touched = moved ? [...new Set([...changed, ...after.keys()])] : changed, out = [];

  // An emptied shard is kept as {}, so the stream still shows the new state to whoever watches for removed guests.
  const shards = new Map(touched.filter(k => k.startsWith('g:')).map(k => [shard(k.slice(2)), {}]));
  if (shards.size) for (const [k, g] of after) if (k.startsWith('g:')) { const s = shards.get(shard(g.id)); if (s) s[g.id] = g; }
  for (const [sk, data] of shards) out.push({ Put: item(sk, data) });

  for (const k of touched.filter(k => k.startsWith('r:'))) {
    const r = after.get(k), id = k.slice(2);
    if (!r) { out.push({ Delete: { TableName: TABLE, Key: { pk: pk(weddingId), sk: replanKey(id) } } }); continue; }
    out.push({ Put: item(replanKey(id), r) });
    if (r.status === 'approved' && before.get(k)?.status !== 'approved') out.push({ Put: { TableName: TABLE, Item: { pk: pk(weddingId), sk: 'OUT#' + id, type: 'replan.approved', weddingId, replanId: id, guestIds: r.affected, ttl } } });
  }
  const count = m => [...m.keys()].filter(k => k.startsWith('r:')).length;
  if (count(after) > MAX_REPLANS && count(after) > count(before)) throw new Problem(409, `One book holds up to ${MAX_REPLANS} cancelled journeys.`);
  const m = item('META', meta); m.Item.v = v + 1;
  return [{ Put: { ...m, ConditionExpression: 'v = :v', ExpressionAttributeValues: { ':v': v } } }, ...out];
}

// opts: { now, missing } - a clock for tests, and the words for a book that doesn't exist.
export async function read(weddingId, fn, { now, missing } = {}) {
  for (let n = 0; n < TRIES; n++) { const { v, map } = await load(weddingId, missing); if (await steady(weddingId, v)) return fn(new Book(memory(map), now)); await pause(n); }
  throw busy();
}

// If fn throws, nothing is written.
export async function change(weddingId, fn, { now, missing } = {}) {
  for (let n = 0; n < TRIES; n++) {
    const { v, map } = await load(weddingId, missing), after = new Map(map); let result, error, TransactItems;
    try { result = await fn(new Book(memory(after), now)); TransactItems = writes(weddingId, v, map, after); } catch (e) { error = e; }
    // With nothing to commit, no transaction checks the version, so make sure the answer didn't come from a half-loaded book.
    if (!TransactItems) { if (await steady(weddingId, v)) { if (error) throw error; return result; } }
    else try { await ddb.send(new TransactWriteCommand({ TransactItems })); return result; } catch (e) { if (!lostRace(e)) throw e; }
    await pause(n);
  }
  throw busy();
}

export async function createBook(details, { now, id = newId(12) } = {}) {
  const key = newId(32), map = new Map(); new Book(memory(map), now).create(details, id, await hash(key));
  const data = map.get('meta');
  try { await ddb.send(new PutCommand({ TableName: TABLE, Item: { pk: pk(id), sk: 'META', v: 1, data, ttl: ttlOf(data) }, ConditionExpression: 'attribute_not_exists(pk)' })); }
  catch (e) { if (e.name === 'ConditionalCheckFailedException') throw new Problem(409, 'Try again.'); throw e; }
  return { id, key };
}

// First META becomes a marker with no version: the book stops opening, and any change still running fails its check.
// The marker keeps only the key's hash, so if we stop halfway the family can press delete again. It goes last.
// opts: { keyHash, missing, cleanup } - keyHash refuses anyone else, cleanup erases what lives outside the table.
export async function removeBook(weddingId, { keyHash, missing = 'This book isn’t here any more.', cleanup } = {}) {
  const Key = { pk: pk(weddingId), sk: 'META' };
  try {
    await patient(new UpdateCommand({
      TableName: TABLE, Key, UpdateExpression: 'SET gone = :t, #d = :h REMOVE v', ExpressionAttributeNames: { '#d': 'data', ...(keyHash && { '#k': 'keyHash' }) },
      ConditionExpression: 'attribute_exists(pk)' + (keyHash ? ' AND #d.#k = :k' : ''),
      ExpressionAttributeValues: { ':t': true, ':h': { keyHash: keyHash || 'none' }, ...(keyHash && { ':k': keyHash }) }
    }));
  } catch (e) { if (e.name !== 'ConditionalCheckFailedException') throw e; if (keyHash) throw new Problem(404, missing); }
  for (let found = true; found;) {
    found = false; let batch = [];
    const flush = async () => { for (let left = batch, n = 0; left.length; n++) { if (n) await pause(n); if (n > TRIES) throw new Error('Deletes kept being refused'); left = (await patient(new BatchWriteCommand({ RequestItems: { [TABLE]: left } }))).UnprocessedItems?.[TABLE] || []; } batch = []; };
    for await (const { sk } of items(weddingId, '', { ProjectionExpression: 'sk' })) if (sk !== 'META') { found = true; batch.push({ DeleteRequest: { Key: { pk: pk(weddingId), sk } } }); if (batch.length === 25) await flush(); }
    await flush();
  }
  await cleanup?.();
  await patient(new DeleteCommand({ TableName: TABLE, Key }));
}
