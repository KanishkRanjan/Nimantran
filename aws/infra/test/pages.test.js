// Runs the two CloudFront Functions' real code against sample addresses.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { edge, pagesCode, siteFiles } from '../lib/pages.js';

const run = (code, uri, headers = {}) => JSON.parse(JSON.stringify(vm.runInNewContext(code + '\nhandler(event)', { event: { viewer: { ip: '203.0.113.9' }, request: { method: 'GET', uri, headers, querystring: {} } } })));
const code = pagesCode(siteFiles()), id = 'abc234defg56';

test('each address opens the right page', () => {
  for (const [uri, file] of Object.entries({ '/': '/index.html', '/new': '/new.html', '/privacy': '/privacy.html', [`/e/${id}`]: '/host.html', [`/e/${id}/`]: '/host.html', [`/g/${id}`]: '/guest.html', '/app.css': '/app.css', '/fonts/rozha-latin.woff2': '/fonts/rozha-latin.woff2' })) assert.equal(run(code, uri).uri, file, uri);
});
test('anything else is a real 404 with the security headers', () => {
  for (const uri of ['/nope', '/e/short', `/e/${id}/x`, '/e/ABC234DEFG56', '/_headers', '/.DS_Store', '/../api.js', '/fonts/', '//']) {
    const r = run(code, uri); assert.equal(r.statusCode, 404, uri); assert.match(r.body.data, /guest list/); assert.match(r.headers['content-security-policy'].value, /default-src 'none'/);
  }
});
test('every file of the site can be reached', () => { for (const f of siteFiles()) assert.equal(run(code, f).uri, f); });
test('the control room opens at /room once the app is built, and its files are served', () => {
  const room = ['/room/index.html', '/room/assets/index-a1.js', '/room/assets/maplibre-gl-worker-b2.mjs'], built = pagesCode([...siteFiles(), ...room]);
  for (const uri of ['/room', '/room/']) assert.equal(run(built, uri).uri, '/room/index.html', uri);
  for (const f of room) assert.equal(run(built, f).uri, f);
  for (const uri of ['/room/assets/nope.js', '/room/x']) assert.equal(run(built, uri).statusCode, 404, uri);
  assert.equal(run(pagesCode(siteFiles()), '/room').statusCode, 404);
});
test('the front page is the landing page once it is built, and the old page stays at /index.html', () => {
  const room = ['/room/index.html', '/room/landing.html', '/room/assets/landing-c3.js'], built = pagesCode([...siteFiles(), ...room]);
  assert.equal(run(built, '/').uri, '/room/landing.html');
  assert.equal(run(built, '/index.html').uri, '/index.html');
  assert.equal(run(built, '/room').uri, '/room/index.html');
  assert.equal(run(built, '/room/landing.html').uri, '/room/landing.html');
  assert.equal(run(built, '/room/assets/landing-c3.js').uri, '/room/assets/landing-c3.js');
  assert.equal(run(pagesCode([...siteFiles(), '/room/index.html']), '/').uri, '/index.html');
  assert.equal(run(code, '/').uri, '/index.html');
});
test('both functions fit CloudFront’s 10 KB limit', () => { for (const c of [code, edge('viewer-ip.js')]) assert.ok(Buffer.byteLength(c) < 10_240, String(Buffer.byteLength(c))); });
test('a visitor can’t choose their own address', () => assert.equal(run(edge('viewer-ip.js'), '/api/health', { 'x-viewer-ip': { value: '1.2.3.4' } }).headers['x-viewer-ip'].value, '203.0.113.9'));
