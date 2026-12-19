import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { retrying, UPLOAD_TRIES } from '../lib/retry.js';

const quiet = { wait: () => {}, say: () => {} };

test('a dropped upload is tried again, waiting twice as long each time, and the first success ends it', () => {
  const waits = [], said = []; let calls = 0;
  const step = retrying((cmd, args) => { calls++; if (calls < 3) throw new Error('connection closed'); return `${cmd} ${args.join(' ')}`; }, { wait: ms => waits.push(ms), say: m => said.push(m) });
  assert.equal(step('aws', ['s3', 'cp']), 'aws s3 cp');
  assert.equal(calls, 3); assert.deepEqual(waits, [2000, 4000]); assert.match(said[0], /attempt 2 of 5/);
});

test('after the last try the real error is thrown, so the deploy still fails loudly', () => {
  let calls = 0;
  const step = retrying(() => { calls++; throw new Error('still down'); }, quiet);
  assert.throws(() => step(), /still down/); assert.equal(calls, UPLOAD_TRIES);
});

test('a step that works is run once, with no wait', () => {
  let calls = 0, waited = false;
  assert.equal(retrying(() => ++calls, { ...quiet, wait: () => { waited = true; } })(), 1); assert.equal(waited, false);
});

test('every site upload in the deploy script goes through the retry, and nothing else does', () => {
  const code = readFileSync(new URL('../deploy.js', import.meta.url), 'utf8');
  assert.equal(code.match(/upload\('aws', \['s3', '(cp|sync)'/g).length, 4);
  assert.equal(code.match(/run\('aws', \['s3'/g), null);
  assert.match(code, /run\('aws', \['cloudfront', 'create-invalidation'/);
});
