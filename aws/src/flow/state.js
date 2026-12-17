// Outreach progress: one small item per household per approved plan. The guest book stays the truth; these
// items only follow it. Every change is a conditional write, so a state moves forward and a final one never changes.
import { GetCommand, QueryCommand, UpdateCommand, DeleteCommand, TransactWriteCommand } from '@aws-sdk/lib-dynamodb';
import { SFNClient, SendTaskSuccessCommand } from '@aws-sdk/client-sfn';
import { Problem } from '../../../src/wedding.js';
import { ddb, TABLE, read } from '../store.js';

export const FINAL = ['confirmed', 'help', 'noreply', 'failed'];
const CRASH_MS = 60_000, NEVER_STARTED = 30 * 60_000, LATE = 60 * 60_000, TRIES = 20;

// Everything that touches the outside world. Tests swap these.
let sfn; export const io = { ddb, read, now: () => Date.now(), sleep: ms => new Promise(r => setTimeout(r, ms)), get sfn() { return sfn ||= new SFNClient({}); }, set sfn(v) { sfn = v; } };

export const audioKey = (weddingId, replanId, guestId) => `audio/${weddingId}/${replanId}/${guestId}.mp3`;
export const isFinal = row => FINAL.includes(row.state);
const pk = id => 'W#' + id, rowKey = (w, r, g) => ({ pk: pk(w), sk: `O#${r}#${g}` }), keyOf = row => ({ pk: row.pk, sk: row.sk });
const lost = e => e.name === 'ConditionalCheckFailedException';
export const pause = n => io.sleep(Math.random() * Math.min(2000, 50 * 2 ** n));
export const each = async (list, fn, size = 20) => { const todo = [...list]; await Promise.all(Array.from({ length: Math.min(size, todo.length) }, async () => { while (todo.length) await fn(todo.shift()); })); };

// DynamoDB refuses a write while a transaction holds the same item. Waiting a moment is enough.
async function send(command) { for (let n = 0; ; n++) try { return await io.ddb.send(command); } catch (e) { if (e.name !== 'TransactionConflictException' || n >= TRIES) throw e; await pause(n); } }
const get = async Key => (await send(new GetCommand({ TableName: TABLE, Key, ConsistentRead: true }))).Item;
// Returns the new item, or null if the condition no longer holds (or the book is erased).
async function update(Key, UpdateExpression, ConditionExpression, values, more = {}) {
  try { return (await send(new UpdateCommand({ TableName: TABLE, Key, UpdateExpression, ConditionExpression, ExpressionAttributeValues: { ...values, ...(/:now\b/.test(UpdateExpression) && { ':now': io.now() }) }, ReturnValues: 'ALL_NEW', ...more }))).Attributes; } catch (e) { if (lost(e)) return null; throw e; }
}
const S = { ExpressionAttributeNames: { '#s': 'state' } };

export async function rows(weddingId, replanId) {
  const out = []; let ExclusiveStartKey;
  do {
    const r = await send(new QueryCommand({ TableName: TABLE, ConsistentRead: true, KeyConditionExpression: 'pk = :p AND begins_with(sk, :s)', ExpressionAttributeValues: { ':p': pk(weddingId), ':s': replanId ? `O#${replanId}#` : 'O#' }, ExclusiveStartKey }));
    out.push(...r.Items); ExclusiveStartKey = r.LastEvaluatedKey;
  } while (ExclusiveStartKey);
  return out;
}
export const row = (weddingId, replanId, guestId) => get(rowKey(weddingId, replanId, guestId));

// The book as it is now, or null once it is erased. v is read first, so a write conditioned on it proves nothing changed since.
export async function look(weddingId) {
  const v = (await get({ pk: pk(weddingId), sk: 'META' }))?.v; if (v === undefined) return null;
  try { return await io.read(weddingId, b => ({ v, meta: b.meta, guests: new Map(b.guests().map(g => [g.id, g])), replans: new Map(b.replans().map(r => [r.id, r])) })); } catch (e) { if (e.status === 404) return null; throw e; }
}

// What the book says about one household and one plan. null: still waiting for them.
// Someone who no longer needs this plan never answered it, so that is a 'noreply' with the reason in why.
export function answer(g, replanId) {
  const p = g?.plan, mine = p?.replan === replanId;
  if (mine && p.state === 'confirmed') return { state: 'confirmed', why: '' };
  if (mine && p.state === 'help') return { state: 'help', why: p.why || '' };
  const why = !g ? 'removed' : g.arrived ? 'arrived' : !p ? 'changed' : !mine ? 'replaced' : '';
  return why ? { state: 'noreply', why } : null;
}

// Writes 'queued' items, only while the book exists. Safe to repeat: existing items keep their state.
export async function queue(weddingId, replanId, guestIds, { ttl, by }) {
  const now = io.now(), check = { ConditionCheck: { TableName: TABLE, Key: { pk: pk(weddingId), sk: 'META' }, ConditionExpression: 'attribute_exists(v)' } };
  for (let i = 0; i < guestIds.length; i += 99) {
    const puts = guestIds.slice(i, i + 99).map(g => ({ Update: {
      TableName: TABLE, Key: rowKey(weddingId, replanId, g), UpdateExpression: 'SET #s = if_not_exists(#s, :queued), guestId = :g, replanId = :r, tries = if_not_exists(tries, :zero), startedAt = if_not_exists(startedAt, :now), updatedAt = if_not_exists(updatedAt, :now), #by = if_not_exists(#by, :by), #ttl = :ttl',
      ExpressionAttributeNames: { '#s': 'state', '#by': 'by', '#ttl': 'ttl' }, ExpressionAttributeValues: { ':queued': 'queued', ':g': g, ':r': replanId, ':zero': 0, ':now': now, ':by': by, ':ttl': ttl }
    } }));
    if (!await commit([check, ...puts])) return false;
  }
  return true;
}
// true: written. false: the first check failed. 'moved': another item's condition failed.
async function commit(TransactItems) {
  for (let n = 0; ; n++) try { await io.ddb.send(new TransactWriteCommand({ TransactItems })); return true; } catch (e) {
    const codes = (e.CancellationReasons || []).map(r => r.Code); if (e.name !== 'TransactionCanceledException') throw e;
    if (codes[0] === 'ConditionalCheckFailed') return false; if (codes.includes('ConditionalCheckFailed')) return 'moved';
    if (n >= TRIES || !codes.some(c => ['TransactionConflict', 'ThrottlingError', 'ProvisionedThroughputExceeded'].includes(c))) throw e;
    await pause(n);
  }
}

// A worker takes a household. The task token is stored before anyone reads the book, so an answer that
// arrives at any moment is seen either by the worker's read or by WatchFn, which then finds the token.
export async function claim(weddingId, replanId, guestId, token) {
  const Key = rowKey(weddingId, replanId, guestId), add = token ? ', tokens :t' : '', values = token && { ':t': new Set([token]) };
  for (let n = 0; n < TRIES; n++) {
    const now = await get(Key); if (!now || isFinal(now)) return now || null;
    const next = now.state === 'ready'
      ? token ? await update(Key, 'ADD tokens :t', '#s = :ready', { ...values, ':ready': 'ready' }, S) : now
      : await update(Key, 'SET #s = :preparing, updatedAt = :now ADD tries :one' + add, '#s IN (:queued, :preparing)', { ...values, ':queued': 'queued', ':preparing': 'preparing', ':one': 1 }, S);
    if (next) return next;
  }
  throw new Error('This household kept changing');
}

// The voice note for this route is stored. A household that already answered keeps its state.
export async function made(r, option) {
  return await update(keyOf(r), 'SET #s = :ready, note = :o, updatedAt = :now', '#s = :preparing', { ':ready': 'ready', ':preparing': 'preparing', ':o': option }, S)
    || await update(keyOf(r), 'SET note = :o', 'attribute_exists(pk) AND #s <> :queued AND #s <> :preparing', { ':o': option, ':queued': 'queued', ':preparing': 'preparing' }, S);
}

// The recording is about to be replaced, so nothing may play it until made() says which route it is for.
export const unmade = async r => r.note ? await update(keyOf(r), 'REMOVE note', 'sk = :k', { ':k': r.sk }) || { ...r, note: undefined } : r;

// Ends the waiting Step Functions tasks. A token that is spent, expired or unknown has nothing left to end.
export async function release(tokens) {
  for (const taskToken of tokens || []) try { await io.sfn.send(new SendTaskSuccessCommand({ taskToken, output: '{}' })); } catch (e) { if (!['TaskTimedOut', 'TaskDoesNotExist', 'InvalidToken'].includes(e.name)) throw e; }
}
// The final state is written first and tokens are cleared last, so a crash in between is finished by the next attempt.
async function finish(r) { if (!r.tokens?.size) return; await release(r.tokens); await update(keyOf(r), 'DELETE tokens :t', 'attribute_exists(pk)', { ':t': r.tokens }); }

const closing = (r, a) => ({ Key: keyOf(r), UpdateExpression: 'SET #s = :s, why = :w, updatedAt = :now', ConditionExpression: 'attribute_exists(pk) AND NOT #s IN (:f0, :f1, :f2, :f3)', values: { ':s': a.state, ':w': a.why, ...Object.fromEntries(FINAL.map((f, i) => [':f' + i, f])) } });

// Brings households in line with the book. Level-triggered: it doesn't matter which event called it, how often or in what order.
// said: answers seen in the stream, in case the book has moved on since. giveUp(row): a last state for those still waiting, or null.
// Giving up is conditioned on the book's version, so nobody who has confirmed can be marked as silent.
// Returns the households still waiting, or null if the book is erased.
export async function settle(weddingId, list, { said = new Map(), giveUp } = {}) {
  for (let n = 0; n < TRIES; n++) {
    await each(list.filter(isFinal), finish);
    const open = list.filter(r => !isFinal(r)); if (!open.length) return [];
    const book = await look(weddingId); if (!book) return null;
    const quit = [], wait = [];
    await each(open, async r => {
      const now = answer(book.guests.get(r.guestId), r.replanId), a = now && now.state !== 'noreply' ? now : said.get(r.sk) || now;
      if (!a) { const last = giveUp?.(r); (last ? quit : wait).push(last ? [r, last] : r); return; }
      const c = closing(r, a), done = await update(c.Key, c.UpdateExpression, c.ConditionExpression, c.values, S); if (done) await finish(done);
    });
    if (!quit.length) return wait;
    for (let i = 0; i < quit.length; i += 99) {
      const now = io.now(), same = { ConditionCheck: { TableName: TABLE, Key: { pk: pk(weddingId), sk: 'META' }, ConditionExpression: 'v = :v', ExpressionAttributeValues: { ':v': book.v } } };
      if (await commit([same, ...quit.slice(i, i + 99).map(([r, a]) => { const { Key, values, ...c } = closing(r, a); return { Update: { TableName: TABLE, Key, ...c, ...S, ExpressionAttributeValues: { ...values, ':now': now } } }; })]) !== true) break;
    }
    // Look again: some may have answered meanwhile, and whoever closed needs their task ended.
    list = (await Promise.all(open.map(r => get(keyOf(r))))).filter(Boolean); if (n) await pause(n);
  }
  throw new Error('This book kept changing');
}
// Long past its deadline: the run itself must have died.
export const overdue = r => io.now() > r.by + LATE;
export const lastWord = r => r.state === 'ready' ? { state: 'noreply', why: 'timeout' } : { state: 'failed', why: 'novoice' };

export async function crashing(weddingId, replanId) { return (await get({ pk: pk(weddingId), sk: 'CRASH#' + replanId }))?.until > io.now(); }
// Demo switch. It lives beside the plan, so it is erased with the book and can never touch another one.
export async function setCrash(weddingId, replanId, on) {
  const Key = { pk: pk(weddingId), sk: 'CRASH#' + replanId }, until = io.now() + CRASH_MS;
  if (!on) { await send(new DeleteCommand({ TableName: TABLE, Key })); return; }
  const there = { ConditionCheck: { TableName: TABLE, Key: { pk: pk(weddingId), sk: 'R#' + replanId }, ConditionExpression: 'attribute_exists(pk)' } };
  if (!await commit([there, { Put: { TableName: TABLE, Item: { ...Key, until, ttl: Math.ceil(until / 1000) + 3600 } } }])) throw new Problem(404, 'That plan isn’t here any more.');
}

// What the family sees. If the machinery itself died, a household long past its deadline shows as needing a call,
// so the list can't show 'waiting' for ever.
export async function listOutreach(weddingId, replanId) {
  const [list, out, plan] = await Promise.all([rows(weddingId, replanId), get({ pk: pk(weddingId), sk: 'OUT#' + replanId }), get({ pk: pk(weddingId), sk: 'R#' + replanId })]);
  const have = new Map(list.map(r => [r.guestId, r])), approved = plan?.data?.approved ?? null;
  const households = [...new Set([...(out?.guestIds || []), ...have.keys()])].map(guestId => {
    const r = have.get(guestId) || { state: 'queued', tries: 0, updatedAt: approved, by: approved + NEVER_STARTED - LATE };
    const last = !isFinal(r) && overdue(r) ? lastWord(r) : r;
    return { guestId, state: last.state, why: last.why || '', tries: r.tries, audio: !!r.note, updatedAt: r.updatedAt };
  });
  return { running: households.some(h => !isFinal(h)), startedAt: list.length ? Math.min(...list.map(r => r.startedAt)) : approved, households };
}
