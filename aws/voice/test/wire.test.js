// The real AWS SDK against a local HTTP/2 server that speaks the event-stream format. No AWS, and made-up credentials.
import { test } from 'node:test'; import assert from 'node:assert/strict'; import { createServer } from 'node:http2';
import { BedrockRuntimeClient } from '@aws-sdk/client-bedrock-runtime'; import { NodeHttp2Handler } from '@smithy/node-http-handler'; import { EventStreamCodec } from '@smithy/core/event-streams';
import { bedrock } from '../bedrock.js'; import { Feed } from '../call.js';

test('the SDK streams both ways at once over HTTP/2', async t => {
  const codec = new EventStreamCodec(b => Buffer.from(b).toString('utf8'), s => Buffer.from(s, 'utf8')), str = value => ({ type: 'string', value });
  const pack = event => codec.encode({ headers: { ':message-type': str('event'), ':event-type': str('chunk'), ':content-type': str('application/json') }, body: Buffer.from(JSON.stringify({ bytes: Buffer.from(JSON.stringify({ event })).toString('base64') })) });
  let path, auth; const server = createServer(); server.on('stream', (s, h) => {
    path = h[':path']; auth = h.authorization; s.respond({ ':status': 200, 'content-type': 'application/vnd.amazon.eventstream' }); let left = Buffer.alloc(0);
    s.on('data', d => { left = Buffer.concat([left, d]); while (left.length >= 4 && left.length >= left.readUInt32BE(0)) { const n = left.readUInt32BE(0), signed = codec.decode(left.subarray(0, n)); left = left.subarray(n); if (!signed.body.length) continue; const inner = codec.decode(signed.body), got = JSON.parse(Buffer.from(JSON.parse(Buffer.from(inner.body)).bytes, 'base64')); s.write(pack({ echo: Object.keys(got.event)[0] })); } }); s.on('end', () => s.end()); s.on('error', () => {});
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const client = new BedrockRuntimeClient({ region: 'us-east-1', endpoint: `http://127.0.0.1:${server.address().port}`, credentials: { accessKeyId: 'local', secretAccessKey: 'local' }, requestHandler: new NodeHttp2Handler({ requestTimeout: 300000, sessionTimeout: 300000, disableConcurrentStreams: false, maxConcurrentStreams: 20 }) });
  t.after(() => { client.destroy(); server.close(); });
  const feed = new Feed(); feed.push({ sessionStart: {} }); const events = await bedrock({ client })(feed, new AbortController().signal);
  assert.deepEqual((await events.next()).value, { echo: 'sessionStart' }); feed.push({ audioInput: { content: 'AAAA' } }); assert.deepEqual((await events.next()).value, { echo: 'audioInput' }); // answered while our side is still open
  feed.push({ sessionEnd: {} }); feed.close(); assert.deepEqual((await events.next()).value, { echo: 'sessionEnd' }); assert.equal((await events.next()).done, true); assert.equal(path, '/model/amazon.nova-2-5-sonic/invoke-with-bidirectional-stream'); assert.match(auth, /^AWS4-HMAC-SHA256 .*us-east-1\/bedrock/);
});
