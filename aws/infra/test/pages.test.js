// Runs the two CloudFront Functions' real code against sample addresses.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { edge, pagesCode, siteFiles } from '../lib/pages.js';

const run = (code, uri, headers = {}) => JSON.parse(JSON.stringify(vm.runInNewContext(code + '\nhandler(event)', { event: { viewer: { ip: '203.0.113.9' }, request: { method: 'GET', uri, headers, querystring: {} } } })));
const code = pagesCode(), id = 'abc234defg56';

test('each address opens the right page', () => {
  for (const [uri, file] of Object.entries({ '/': '/index.html', '/new': '/new.html', '/privacy': '/privacy.html', [`/e/${id}`]: '/host.html', [`/e/${id}/`]: '/host.html', [`/g/${id}`]: '/guest.html', '/app.css': '/app.css', '/fonts/rozha-latin.woff2': '/fonts/rozha-latin.woff2' })) assert.equal(run(code, uri).uri, file, uri);
});
test('anything else is a real 404 with the security headers', () => {
  for (const uri of ['/nope', '/e/short', `/e/${id}/x`, '/e/ABC234DEFG56', '/_headers', '/.DS_Store', '/../api.js', '/fonts/', '//']) {
    const r = run(code, uri); assert.equal(r.statusCode, 404, uri); assert.match(r.body.data, /guest list/); assert.match(r.headers['content-security-policy'].value, /default-src 'none'/);
  }
});
test('every file of the site can be reached', () => { for (const f of siteFiles()) assert.equal(run(code, f).uri, f); });
test('both functions fit CloudFront’s 10 KB limit', () => { for (const c of [code, edge('viewer-ip.js')]) assert.ok(Buffer.byteLength(c) < 10_240, String(Buffer.byteLength(c))); });
test('a visitor can’t choose their own address', () => assert.equal(run(edge('viewer-ip.js'), '/api/health', { 'x-viewer-ip': { value: '1.2.3.4' } }).headers['x-viewer-ip'].value, '203.0.113.9'));
