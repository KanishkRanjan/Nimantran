import test from 'node:test';
import assert from 'node:assert/strict';
import { GetObjectCommand, ListObjectsV2Command } from '@aws-sdk/client-s3';
import { siteServer, withLiveUrl, LIST_FOR_MS, LIVE_META } from '../../src/site/handler.js';

const HTML = 'text/html; charset=utf-8';
const page = text => ({ type: HTML, text });
const objects = {
  'index.html': page('<html><head><title>Home</title></head><body>home</body></html>'),
  'host.html': page('<html><head></head><body>host</body></html>'),
  'guest.html': page('<html><head></head><body>guest</body></html>'),
  'new.html': page('<html><head></head><body>new</body></html>'),
  '404.html': page('<html><head></head><body>No such guest list</body></html>'),
  'room/index.html': page('<html><head></head><body>room</body></html>'),
  'room/landing.html': page('<html><head></head><body>landing</body></html>'),
  'app.css': { type: 'text/css; charset=utf-8', text: 'body{}', cache: 'public, max-age=0, s-maxage=86400, must-revalidate' },
  'fonts/rozha.woff2': { type: 'font/woff2', bytes: Buffer.from([0, 1, 2, 255]), cache: 'public, max-age=31536000, immutable' },
  '.DS_Store': { type: 'application/octet-stream', text: 'x' }
};

function fakeS3(store = objects, pageSize = 4) {
  const seen = [];
  return {
    seen,
    async send(command) {
      seen.push(command.constructor.name);
      if (command instanceof ListObjectsV2Command) {
        const keys = Object.keys(store), from = Number(command.input.ContinuationToken ?? 0), next = from + pageSize;
        return { Contents: keys.slice(from, next).map(Key => ({ Key })), NextContinuationToken: next < keys.length ? String(next) : undefined };
      }
      if (command instanceof GetObjectCommand) {
        const o = store[command.input.Key];
        if (!o) throw Object.assign(new Error('missing'), { name: 'NoSuchKey' });
        const bytes = o.bytes ?? Buffer.from(o.text);
        return { ContentType: o.type, CacheControl: o.cache, Body: { transformToByteArray: async () => new Uint8Array(bytes) } };
      }
      throw new Error('unexpected command');
    }
  };
}

const HEADERS = { 'content-security-policy': "default-src 'none'; connect-src 'self' wss://live.example", 'x-robots-tag': 'noindex' };
const LIVE = 'wss://live.example/live';
const serve = (more = {}) => siteServer({ s3: fakeS3(), bucket: 'site', headers: HEADERS, liveUrl: LIVE, ...more });
const text = r => Buffer.from(r.body, 'base64').toString('utf8');
const get = (handler, rawPath) => handler({ rawPath, requestContext: { http: { method: 'GET' } } });

test('each address opens the right page, with the security headers', async () => {
  const handler = serve();
  for (const [path, body] of Object.entries({ '/': 'landing', '/index.html': 'home', '/new': 'new', '/e/abc234defg56': 'host', '/g/abc234defg56/': 'guest', '/room': 'room', '/room/': 'room' })) {
    const r = await get(handler, path);
    assert.equal(r.statusCode, 200, path); assert.match(text(r), new RegExp(body), path);
    assert.equal(r.headers['content-type'], HTML); assert.equal(r.headers['x-robots-tag'], 'noindex'); assert.equal(r.isBase64Encoded, true);
  }
});

test('the front page is the old page until the landing page is built', async () => {
  const { 'room/landing.html': built, ...unbuilt } = objects, handler = siteServer({ s3: fakeS3(unbuilt), bucket: 'site', headers: HEADERS, liveUrl: LIVE });
  assert.match(text(await get(handler, '/')), /home/);
  assert.match(text(await get(handler, '/index.html')), /home/);
  assert.equal((await get(handler, '/room/landing.html')).statusCode, 404);
});

test('every page is told where live updates are, so the host page and control room still update by themselves', async () => {
  const r = await get(serve(), '/e/abc234defg56');
  assert.match(text(r), new RegExp(`<meta name="${LIVE_META}" content="wss://live.example/live"></head>`));
  assert.equal(withLiveUrl('<head></head>', 'wss://a"b<c&d'), `<head><meta name="${LIVE_META}" content="wss://a&quot;b&lt;c&amp;d"></head>`);
  assert.equal(withLiveUrl('<head></head>', undefined), '<head></head>');
});

test('files keep the type and caching they were uploaded with, and binary files arrive intact', async () => {
  const handler = serve(), css = await get(handler, '/app.css'), font = await get(handler, '/fonts/rozha.woff2');
  assert.equal(css.headers['cache-control'], 'public, max-age=0, s-maxage=86400, must-revalidate'); assert.equal(text(css), 'body{}');
  assert.equal(font.headers['content-type'], 'font/woff2'); assert.deepEqual([...Buffer.from(font.body, 'base64')], [0, 1, 2, 255]);
});

test('anything else is the 404 page with a 404 status and no caching', async () => {
  const handler = serve();
  for (const path of ['/nope', '/e/short', '/e/ABC234DEFG56', '/.DS_Store', '/../index.html', '/%E0%A4%A', '/room/x', '/fonts/']) {
    const r = await get(handler, path);
    assert.equal(r.statusCode, 404, path); assert.match(text(r), /No such guest list/); assert.equal(r.headers['cache-control'], 'no-store');
    assert.match(r.headers['content-security-policy'], /default-src 'none'/);
  }
});

test('the file list is read across every page of results and kept for a minute', async () => {
  let clock = 0; const s3 = fakeS3(objects, 2), handler = serve({ s3, now: () => clock });
  await get(handler, '/'); const lists = () => s3.seen.filter(n => n === 'ListObjectsV2Command').length;
  assert.equal(lists(), Math.ceil(Object.keys(objects).length / 2));
  await get(handler, '/new'); assert.equal(lists(), 5);
  clock = LIST_FOR_MS; await get(handler, '/new'); assert.equal(lists(), 10);
});
