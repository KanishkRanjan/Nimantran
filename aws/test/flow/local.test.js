// The same handlers against DynamoDB Local (real expressions and streams) and Step Functions Local (the real engine).
// Skipped unless FLOW_LOCAL=1. How to start the two containers is in src/flow/README.md.
import { test } from 'node:test'; import assert from 'node:assert/strict'; import http from 'node:http'; import { createHash } from 'node:crypto'; import { readFileSync } from 'node:fs';
const on = process.env.FLOW_LOCAL === '1', DDB = 'http://127.0.0.1:8102', SFN = 'http://127.0.0.1:8103', PORT = 8104, HOUR = 3600_000;
const keys = { region: 'us-east-1', credentials: { accessKeyId: 'local', secretAccessKey: 'local' } };
Object.assign(process.env, on && { DDB_ENDPOINT: DDB, TABLE: 'flow' + Date.now(), AUDIO_BUCKET: 'audio', QUEUE_URL: `http://host.docker.internal:${PORT}/q/outreach.fifo`, WAIT_SECONDS: '25', AWS_REGION: 'us-east-1' });

test('real table, real stream, real state machine', { skip: !on && 'set FLOW_LOCAL=1', timeout: 120_000 }, async t => {
  const { CreateTableCommand, DynamoDBClient } = await import('@aws-sdk/client-dynamodb'), { SFNClient, CreateStateMachineCommand, DescribeExecutionCommand } = await import('@aws-sdk/client-sfn');
  const store = await import('../../src/store.js'), state = await import('../../src/flow/state.js'), start = await import('../../src/flow/start.js'), outreach = await import('../../src/flow/outreach.js'), settle = await import('../../src/flow/settle.js');
  const S = 'S', made = await new DynamoDBClient({ ...keys, endpoint: DDB }).send(new CreateTableCommand({ TableName: store.TABLE, BillingMode: 'PAY_PER_REQUEST', AttributeDefinitions: [{ AttributeName: 'pk', AttributeType: S }, { AttributeName: 'sk', AttributeType: S }], KeySchema: [{ AttributeName: 'pk', KeyType: 'HASH' }, { AttributeName: 'sk', KeyType: 'RANGE' }], StreamSpecification: { StreamEnabled: true, StreamViewType: 'NEW_IMAGE' } }));

  // Queue and Lambda, as Step Functions Local sees them.
  const queue = [], problems = [], s3 = new Map(); let live = true, sweeps = 0;
  const server = http.createServer((q, r) => { let b = ''; q.on('data', c => b += c).on('end', async () => {
    try {
      if (q.url.includes('/functions/')) { const e = JSON.parse(b); if (e.action === 'sweep' && ++sweeps === 1) { r.writeHead(500).end('{}'); return; } r.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(await settle.handler(e))); return; }
      const json = b[0] === '{', m = json ? JSON.parse(b) : Object.fromEntries(new URLSearchParams(b)); queue.push({ body: m.MessageBody, group: m.MessageGroupId, dedupe: m.MessageDeduplicationId, n: 0, at: 0 }); const md5 = createHash('md5').update(m.MessageBody).digest('hex');
      if (json) r.writeHead(200, { 'content-type': 'application/x-amz-json-1.0' }).end(JSON.stringify({ MessageId: 'm' + queue.length, MD5OfMessageBody: md5 }));
      else r.writeHead(200, { 'content-type': 'text/xml' }).end(`<SendMessageResponse><SendMessageResult><MessageId>m${queue.length}</MessageId><MD5OfMessageBody>${md5}</MD5OfMessageBody></SendMessageResult><ResponseMetadata><RequestId>r</RequestId></ResponseMetadata></SendMessageResponse>`);
    } catch (e) { problems.push(e); r.writeHead(500).end('{}'); }
  }); }).listen(PORT); t.after(() => { live = false; server.closeAllConnections(); server.close(); });

  const sfn = new SFNClient({ ...keys, endpoint: SFN, disableHostPrefix: true }); let text = readFileSync(new URL('../../src/flow/definition.asl.json', import.meta.url), 'utf8').replaceAll('${QueueUrl}', process.env.QUEUE_URL).replaceAll('${SettleFunctionArn}', 'arn:aws:lambda:us-east-1:123456789012:function:watch');
  const create = definition => sfn.send(new CreateStateMachineCommand({ name: 'flow' + Date.now(), definition, roleArn: 'arn:aws:iam::123456789012:role/local' }));
  // Step Functions Local may not know distributed maps. Then the map runs inline, with everything else unchanged.
  let machine; try { machine = await create(text); t.diagnostic('map: distributed'); } catch (e) { t.diagnostic(`map: inline, because: ${e.message.slice(0, 200)}`); const d = JSON.parse(text), m = d.States['Every household']; delete m.ToleratedFailurePercentage; delete m.Label; m.MaxConcurrency = 40; delete m.ItemProcessor.ProcessorConfig; machine = await create(JSON.stringify(d)); }
  process.env.STATE_MACHINE_ARN = machine.stateMachineArn; let polly = 0;
  Object.assign(state.io, { starter: sfn, polly: { send: async () => { if (++polly % 3 === 1) throw Object.assign(new Error('busy'), { name: 'ThrottlingException' }); return { AudioStream: { transformToByteArray: async () => Buffer.from('mp3') } }; } }, s3: { send: async c => c.constructor.name[0] === 'P' ? s3.set(c.input.Key, c.input.Metadata.option) : s3.delete(c.input.Key) }, sqs: { send: async () => ({}) } }); state.io.sfn = sfn;

  const nap = ms => new Promise(r => setTimeout(r, ms)), api = async (op, body) => (await fetch(DDB, { method: 'POST', headers: { 'x-amz-target': 'DynamoDBStreams_20120810.' + op, 'content-type': 'application/x-amz-json-1.0', authorization: 'AWS4-HMAC-SHA256 Credential=local/20260101/us-east-1/dynamodb/aws4_request, SignedHeaders=host, Signature=x' }, body: JSON.stringify(body) })).json();
  const StreamArn = made.TableDescription.LatestStreamArn;
  const follow = async (handler, want) => { const done = new Set(); while (live) { const d = await api('DescribeStream', { StreamArn }); for (const { ShardId } of d.StreamDescription.Shards) { let { ShardIterator } = await api('GetShardIterator', { StreamArn, ShardId, ShardIteratorType: 'TRIM_HORIZON' }); for (let n = 0; ShardIterator && n < 5; n++) { const x = await api('GetRecords', { ShardIterator }), fresh = (x.Records || []).filter(r => want(r) && !done.has(r.dynamodb.SequenceNumber)); if (fresh.length) { const f = (await handler({ Records: fresh })).batchItemFailures; if (!f.length) fresh.forEach(r => done.add(r.dynamodb.SequenceNumber)); } if (!x.Records?.length) break; ShardIterator = x.NextShardIterator; } } await nap(150); } };
  const work = async () => { while (live) { const now = Date.now(), batch = queue.filter(m => m.at <= now).slice(0, 5); for (const m of batch) { m.n++; m.at = now + 1000; } if (batch.length) { const f = new Set((await outreach.handler({ Records: batch.map(m => ({ messageId: m.dedupe, receiptHandle: 'x', body: m.body, attributes: { ApproximateReceiveCount: String(m.n) } })) })).batchItemFailures.map(x => x.itemIdentifier)); for (const m of batch) if (!f.has(m.dedupe)) queue.splice(queue.indexOf(m), 1); } await nap(50); } };
  const safe = p => p.catch(e => { problems.push(e); }); safe(follow(start.handler, r => r.eventName === 'INSERT' && r.dynamodb.Keys.sk.S.startsWith('OUT#'))); safe(follow(settle.handler, r => r.eventName !== 'INSERT' && r.dynamodb.Keys.sk.S.startsWith('G#'))); safe(work());

  const stamp = h => new Date(Date.now() + h * HOUR + 330 * 60000).toISOString().slice(0, 16), trip = { mode: 'flight', number: 'NV214', dep: stamp(12), arr: stamp(14), drop: 'Airport' };
  const { id } = await store.createBook({ title: 'A', hosts: [{ name: 'C' }], venue: 'D', city: 'E', sessions: [{ type: 'main', start: stamp(40) }], lang: 'hi' });
  await store.change(id, b => b.act('guests.add', { guests: Array.from({ length: 40 }, (_, i) => ({ name: 'g' + i, size: 1, rsvp: 'yes', trip })) }));
  const key = await store.read(id, b => b.hostView().guests[0].key); await store.change(id, b => b.act('replan.draft', { key, options: [{ label: 'Train', mode: 'train', number: '1', dep: stamp(9), arr: stamp(20), drop: 'Station', seats: 38 }] }));
  const rid = await store.read(id, b => b.replans()[0].id); await store.change(id, b => b.act('replan.approve', { id: rid })); await state.setCrash(id, rid, true); await nap(2500); assert.ok(await state.crashing(id, rid)); await state.setCrash(id, rid, false);
  const until = async (what, f) => { for (let n = 0; n < 400; n++) { if (problems.length) throw problems[0]; if (await f()) return; await nap(150); } const l = await state.listOutreach(id, rid); throw new Error(what + ' ' + JSON.stringify(l.households.reduce((n, h) => ({ ...n, [h.state]: (n[h.state] || 0) + 1 }), {}))); };
  const count = async () => (await state.listOutreach(id, rid)).households.reduce((n, h) => ({ ...n, [h.state]: (n[h.state] || 0) + 1 }), {});
  await until('voice notes', async () => (await count()).ready >= 35);
  const ready = (await state.listOutreach(id, rid)).households.filter(h => h.state === 'ready').map(h => h.guestId);
  await store.change(id, b => b.guestAct(b.guest(ready[0]).token, 'confirm', { option: 'o1' })); await store.change(id, b => b.guestAct(b.guest(ready[1]).token, 'help')); await store.change(id, b => b.act('guest.remove', { id: ready[2] }));
  await until('answers', async () => { const c = await count(); return c.confirmed === 1 && c.help === 3 && c.noreply === 1; });
  const run = () => sfn.send(new DescribeExecutionCommand({ executionArn: machine.stateMachineArn.replace(':stateMachine:', ':execution:') + `:${id}-${rid}` }));
  await until('the end', async () => (await run()).status !== 'RUNNING'); const end = await run(); assert.equal(end.status, 'SUCCEEDED', JSON.stringify(end)); assert.ok(sweeps >= 2);
  const c = await count(); t.diagnostic(JSON.stringify(c)); assert.equal(c.confirmed + c.help + (c.noreply || 0) + (c.failed || 0), 40); assert.deepEqual(JSON.parse(end.output), c); assert.ok((await state.rows(id, rid)).every(r => !r.tokens)); assert.deepEqual(problems, []);
  await store.removeBook(id); assert.equal((await state.rows(id, rid)).length, 0);
});
