import test from 'node:test';
import assert from 'node:assert/strict';
import { classify, sorted, parse, MODEL } from '../../src/news/classify.js';
import { io } from '../../src/news/io.js';
import { model } from './fakes.js';

const a = { headline: 'Fog shuts Delhi runway', url: 'https://example.in/a', outlet: 'example.in', published: '2026-12-20', snippet: '' };

test('the model sorts a headline into type, place and dates', async () => {
  io.bedrock = model({ [a.headline]: { type: 'weather', places: ['Delhi'], from: '2026-12-20', to: '2026-12-21', modes: ['flight'], summary: 'Fog closes a runway at Delhi.', travel: true } });
  const s = await classify(a);
  assert.deepEqual(s, { type: 'weather', places: ['Delhi'], from: '2026-12-20', to: '2026-12-21', summary: 'Fog closes a runway at Delhi.', travel: true, modes: ['flight'], airlines: [], trains: [] });
  assert.equal(io.bedrock.seen[0].modelId, MODEL); assert.equal(MODEL, 'global.amazon.nova-2-lite-v1:0');
});
test('the model sees only the article, never guest data', async () => {
  io.bedrock = model({ [a.headline]: { type: 'weather' } });
  await classify(a);
  assert.equal(io.bedrock.seen[0].text, 'Published: 2026-12-20\nOutlet: example.in\nHeadline: Fog shuts Delhi runway');
});
test('an unknown type becomes other, and bad dates fall back to the published day', () => {
  const s = sorted({ type: 'riot', from: 'soon', to: '2020-01-01' }, a);
  assert.equal(s.type, 'other'); assert.equal(s.from, '2026-12-20'); assert.equal(s.to, '2026-12-20');
});
test('a story lasts at most two weeks', () => assert.equal(sorted({ type: 'strike', from: '2026-12-20', to: '2027-06-01' }, a).to, '2027-01-03'));
test('a summary that copies the headline is replaced by our own line', () => {
  assert.equal(sorted({ type: 'weather', places: ['Delhi'], summary: 'Fog shuts Delhi runway' }, a).summary, 'Weather reported in Delhi, 2026-12-20.');
  assert.equal(sorted({ type: 'strike', from: '2026-12-20', to: '2026-12-21' }, a).summary, 'Strike reported, 2026-12-20 to 2026-12-21.');
  assert.ok(sorted({ summary: 'x'.repeat(500) }, a).summary.length <= 140);
});
test('only real codes pass: two-character airlines, five-digit trains, known modes', () => {
  const s = sorted({ airlines: ['6e', 'IndiGo', 7], trains: ['12301', 'Rajdhani', '123'], modes: ['flight', 'boat'], places: ['Delhi', '', 'x'.repeat(80), 5] }, a);
  assert.deepEqual([s.airlines, s.trains, s.modes, s.places], [['6E'], ['12301'], ['flight'], ['Delhi']]);
});
test('a reply that is not JSON still gives a safe story', async () => {
  assert.equal(parse('no json here'), null); assert.equal(parse('{broken'), null); assert.deepEqual(parse('ok {"a":1} done'), { a: 1 });
  io.bedrock = model({ [a.headline]: 'I cannot help with that.' });
  const s = await classify(a); assert.equal(s.type, 'other'); assert.equal(s.travel, true);
});
