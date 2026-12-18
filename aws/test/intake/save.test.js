import test from 'node:test';
import assert from 'node:assert/strict';
import { GetCommand, QueryCommand } from '@aws-sdk/lib-dynamodb';
import { store } from '../core/setup.js';
import { CARDS, fakeWorld } from './fakes.js';

Object.assign(process.env, { INTAKE_BUCKET: 'cards-bucket', INTAKE_PROJECT_ARN: 'arn:aws:bedrock:us-east-1:111111111111:data-automation-project/invite', INTAKE_PROFILE_ARN: 'arn:aws:bedrock:us-east-1:111111111111:data-automation-profile/us.data-automation-v1' });
const { io, handler, readInvite, saveInvite, expiry } = await import('../../src/intake/invite.js');

const NOW = Date.parse('2026-12-18T06:00Z');
io.now = () => NOW;
const job = (name, travellerId) => ({ travellerId, docId: name, type: CARDS[name] });
const item = async (travellerId, docId) => (await store.ddb.send(new GetCommand({ TableName: store.TABLE, Key: { pk: 'U#' + travellerId, sk: 'DOC#' + docId }, ConsistentRead: true }))).Item;
const docsOf = async travellerId => (await store.ddb.send(new QueryCommand({ TableName: store.TABLE, ConsistentRead: true, KeyConditionExpression: 'pk = :p', ExpressionAttributeValues: { ':p': 'U#' + travellerId } }))).Items;

test('a forwarded card is read and kept under its traveller with every field and score', async () => {
  fakeWorld(io);
  assert.deepEqual(await handler(job('hindi', 'trav-a')), { docId: 'hindi', state: 'read', review: ['sessions.1.start'] });
  const saved = await item('trav-a', 'hindi');
  assert.equal(saved.kind, 'invite'); assert.equal(saved.state, 'read'); assert.equal(saved.key, 'cards/trav-a/hindi.png'); assert.equal(saved.at, NOW);
  assert.deepEqual(saved.invite.sessions[1].start, { value: '2027-01-03T17:00', confidence: 0.62, low: true });
  assert.equal(saved.invite.venue.place.placeId, 'place-jaipur-1');
  assert.equal(saved.ttl, expiry(saved.invite, NOW));
});

test('reading the same card twice leaves one item and one Data Automation job', async () => {
  const { bda } = fakeWorld(io);
  await handler(job('english', 'trav-b')); await handler(job('english', 'trav-b'));
  assert.equal((await docsOf('trav-b')).length, 1); assert.equal(bda.jobs.size, 1);
});

test('a file that is not an invite is saved as unreadable, with nothing guessed', async () => {
  fakeWorld(io, { match: false });
  assert.deepEqual(await handler(job('mixed', 'trav-c')), { docId: 'mixed', state: 'unreadable', review: [] });
  const saved = await item('trav-c', 'mixed');
  assert.equal(saved.state, 'unreadable'); assert.equal(saved.invite, null); assert.equal(saved.ttl, Math.floor(NOW / 1000) + 90 * 86400);
});

test('a failed read saves nothing, so a retry starts clean', async () => {
  fakeWorld(io, { status: 'ServiceError' });
  await assert.rejects(handler(job('english', 'trav-d')), { name: 'ReadFailed' });
  assert.deepEqual(await docsOf('trav-d'), []);
});

test('one traveller’s cards are never under another traveller', async () => {
  fakeWorld(io);
  const invite = await readInvite(job('english', 'trav-e'));
  await saveInvite(job('english', 'trav-e'), invite);
  assert.equal((await docsOf('trav-e')).length, 1); assert.deepEqual(await docsOf('trav-f'), []);
  await assert.rejects(saveInvite({ ...job('english', 'trav-e'), travellerId: 'trav-e#DOC' }, invite), { name: 'BadInput' });
});

test('logs name the outcome and counts, never the card’s words', async () => {
  fakeWorld(io);
  const lines = [], log = console.log; console.log = l => lines.push(l);
  try { await handler(job('hindi', 'trav-g')); } finally { console.log = log; }
  assert.deepEqual(lines.map(l => JSON.parse(l)), [{ event: 'intake.invite.read', sessions: 3, review: 1 }]);
  assert.ok(!lines.join().includes('trav-g'));
});
