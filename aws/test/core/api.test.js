import { test, after, beforeEach } from 'node:test'; import assert from 'node:assert/strict';
import { DeleteTableCommand } from '@aws-sdk/client-dynamodb'; import { PutCommand } from '@aws-sdk/lib-dynamodb'; import { S3Client } from '@aws-sdk/client-s3'; import { verify } from '../../voice/ticket.js';
import { store, ist, details, trip, KEY, route, people, dump } from './setup.js'; import { handler, caller, deps } from '../../src/api.js'; import { pageHeaders } from '../../src/dev-server.js';
after(() => store.ddb.send(new DeleteTableCommand({ TableName: store.TABLE })));
const real = { ...deps }; let ip = 0; beforeEach(() => { ip++; Object.assign(deps, real); for (const k of ['AUDIO_BUCKET', 'VOICE_SECRET_ARN', 'ORIGIN_SECRET']) delete process.env[k]; });
const raw = (method, path, { token, body, headers = {}, ...rest } = {}) => handler({ rawPath: path, headers: { ...(body !== undefined && { 'content-type': 'application/json' }), ...(token && { authorization: 'Bearer ' + token }), ...headers }, body: typeof body === 'string' ? body : body && JSON.stringify(body), requestContext: { requestId: 'r', http: { method, sourceIp: '10.0.0.' + ip } }, ...rest });
const call = async (...a) => { const r = await raw(...a); return { status: r.statusCode, ...JSON.parse(r.body) }; };
const make = async (n = 2) => { const { id, key } = await call('POST', '/api/events', { body: details() }), host = (type, data) => call(type ? 'POST' : 'GET', '/api/e/' + id, { token: key, body: type && { type, data } }); const r = n ? await host('guests.add', { guests: people(n) }) : await host(); return { id, key, host, guests: r.guests }; };
const planned = async () => { const w = await make(); let r = await w.host('replan.draft', { key: KEY, options: [route(10), route(10, { number: '2' })] }); const rid = r.replans[0].id; r = await w.host('replan.approve', { id: rid }); return { ...w, rid, g: r.guests[0] }; };

test('refusals give the documented status and message', async () => {
  const { id, key } = await make(0), on = '/api/e/' + id, s = async (...a) => { const r = await call(...a); return [r.status, r.error]; };
  assert.deepEqual(await s('PUT', on, { token: key }), [405, 'Not allowed.']);
  assert.deepEqual(await s('GET', '/api/nope'), [404, 'Not found.']);
  assert.deepEqual(await s('GET', on), [404, 'This link is incomplete. Copy all of it and try again.']);
  assert.deepEqual(await s('GET', on, { token: 'a'.repeat(32) }), [404, 'This book doesn’t open with that link. Check you copied all of it.']);
  assert.deepEqual(await s('GET', '/api/e/' + 'a'.repeat(12), { token: key }), [404, 'This book doesn’t open with that link. Check you copied all of it.']);
  assert.deepEqual(await s('GET', '/api/g/' + 'a'.repeat(12), { token: 'a'.repeat(20) }), [404, 'This link doesn’t work. Ask the family for a new one.']);
  assert.deepEqual(await s('POST', on, { token: key, body: '{oops' }), [400, 'That didn’t arrive properly. Try again.']);
  assert.deepEqual(await s('POST', on, { token: key, body: {} }), [400, 'Unknown action.']);
  assert.deepEqual(await s('POST', on, { token: key, body: 'x', headers: { 'content-type': 'text/plain' } }), [415, 'Send JSON.']);
  assert.deepEqual(await s('POST', on, { token: key, body: JSON.stringify({ type: 'x', data: 'y'.repeat(400001) }) }), [413, 'That’s too much at once. Split the list in two.']);
  assert.equal((await call('POST', on, { token: key, isBase64Encoded: true, body: Buffer.from(JSON.stringify({ type: 'guests.add', data: { guests: [{ name: 'नानी', size: 1 }] } })).toString('base64') })).guests[0].name, 'नानी');
  const r = await raw('GET', on, { token: key }); assert.equal(r.headers['cache-control'], 'no-store'); assert.ok(!r.body.includes('keyHash'));
});

test('a stale approval is refused but the fresh draft is saved', async () => {
  const w = await make(), d = await w.host('replan.draft', { key: KEY, options: [route(10)] }), id = d.replans[0].id; await w.host('guest.remove', { id: w.guests[0].id });
  const r = await w.host('replan.approve', { id }); assert.equal(r.status, 409); assert.match(r.error, /Something changed/);
  assert.equal((await w.host()).replans[0].affected.length, 1); assert.equal((await w.host('replan.approve', { id })).status, 200);
});

test('rate limits: 8 new books and 240 requests a minute for each caller', async () => {
  while (new Date().getSeconds() > 50) await new Promise(r => setTimeout(r, 500)); // limits run by the clock minute
  const made = []; for (let i = 0; i < 9; i++) made.push((await call('POST', '/api/events', { body: details() })).status); assert.deepEqual(made, [...Array(8).fill(200), 429]);
  const all = await Promise.all(Array.from({ length: 240 }, () => call('GET', '/api/nope'))); assert.equal(all.filter(r => r.status === 429).length, 9);
  ip += 100; assert.equal((await call('GET', '/api/nope')).status, 404);
});

test('the viewer address counts only with CloudFront’s secret', () => {
  const e = headers => ({ headers, requestContext: { http: { sourceIp: '1.1.1.1' } } }), h = { 'x-viewer-ip': '9.9.9.9', 'x-origin-secret': 'yes', 'x-forwarded-for': '8.8.8.8' };
  assert.equal(caller(e(h)), '1.1.1.1'); process.env.ORIGIN_SECRET = 'yes';
  assert.equal(caller(e(h)), '9.9.9.9'); assert.equal(caller(e({ ...h, 'x-origin-secret': 'no' })), '1.1.1.1'); assert.equal(caller(e({ 'x-viewer-ip': '9.9.9.9' })), '1.1.1.1');
  const v6 = ip => caller(e({ ...h, 'x-viewer-ip': ip })); assert.equal(v6('2001:db8:0:1::5'), v6('2001:0db8:0:1:9:8:7:6')); assert.notEqual(v6('2001:db8:0:1::5'), v6('2001:db8:0:2::5'));
});

test('health says it is AWS', async () => {
  assert.deepEqual(await call('GET', '/api/health'), { status: 200, ok: true, storage: true, aws: true, voice: false, live: false, map: null, helpline: false, arrivals: false }); process.env.VOICE_SECRET_ARN = 'x'; assert.equal((await call('GET', '/api/health')).voice, true);
  process.env.LIVE = 'on'; assert.equal((await call('GET', '/api/health')).live, true); delete process.env.LIVE;
  process.env.MAP_STYLE = 'https://maps.example/style'; assert.equal((await call('GET', '/api/health')).map, 'https://maps.example/style'); delete process.env.MAP_STYLE;
  process.env.HELPLINE = 'on'; assert.equal((await call('GET', '/api/health')).helpline, true); delete process.env.HELPLINE;
  process.env.TRACKER = 'guests'; assert.equal((await call('GET', '/api/health')).arrivals, true); delete process.env.TRACKER;
});

test('outreach and the crash switch are for the host only', async () => {
  const w = await planned(), path = `/api/e/${w.id}/outreach/${w.rid}`, crash = async () => (await dump(w.id)).some(i => i.sk === 'CRASH#' + w.rid);
  const r = await call('GET', path, { token: w.key }); assert.equal(r.status, 200); assert.equal(r.running, true); assert.deepEqual(r.households.map(h => [h.guestId, h.state, h.audio]).sort(), w.guests.map(g => [g.id, 'queued', false]).sort());
  assert.equal((await call('POST', path + '/crash', { token: w.g.token, body: { on: true } })).status, 404); assert.equal((await call('POST', path + '/crash', { token: w.key, body: { on: 'yes' } })).status, 400); assert.equal(await crash(), false);
  assert.deepEqual(await call('POST', path + '/crash', { token: w.key, body: { on: true } }), { status: 200, on: true }); assert.equal(await crash(), true);
  assert.equal((await call('POST', path + '/crash', { token: w.key, body: { on: false } })).status, 200); assert.equal(await crash(), false);
  assert.equal((await call('GET', path + '/crash', { token: w.key })).status, 404); assert.equal((await call('POST', path, { token: w.key, body: {} })).status, 404); assert.equal((await call('GET', path, { token: w.g.token })).status, 404); assert.equal((await call('GET', `/api/e/${w.id}/outreach/${'a'.repeat(8)}`, { token: w.key })).status, 404);
});

test('a voice note plays only for its own guest, and only for the route they still hold', async () => {
  const w = await planned(), get = t => call('GET', `/api/g/${w.id}/audio`, { token: t });
  deps.s3 = () => new S3Client({ region: 'us-east-1', credentials: { accessKeyId: 'local', secretAccessKey: 'local' } }); // signing needs no network
  const note = option => store.ddb.send(new PutCommand({ TableName: store.TABLE, Item: { pk: 'E#' + w.id, sk: `O#${w.rid}#${w.g.id}`, state: 'ready', note: option } }));
  await note('o1'); assert.equal((await get(w.g.token)).url, null); process.env.AUDIO_BUCKET = 'test-audio';
  const url = new URL((await get(w.g.token)).url); assert.equal(url.pathname, `/audio/${w.id}/${w.rid}/${w.g.id}.mp3`); assert.equal(url.searchParams.get('X-Amz-Expires'), '300'); assert.ok(pageHeaders(true)['content-security-policy'].includes(url.origin));
  assert.equal((await get('a'.repeat(20))).status, 404); assert.equal((await get(w.guests.find(g => g.id !== w.g.id).token)).url, null);
  await w.host('plan.assign', { id: w.g.id, option: 'o2' }); assert.equal((await get(w.g.token)).url, null); await note('o2'); assert.ok((await get(w.g.token)).url);
});

test('voice tickets name the guest, or are null when voice is off', async () => {
  const w = await planned(), secret = 's'.repeat(40), get = t => call('POST', `/api/g/${w.id}/voice`, { token: t }); assert.equal((await get(w.g.token)).ticket, null); assert.equal((await get('a'.repeat(20))).status, 404);
  process.env.VOICE_SECRET_ARN = 'x'; deps.secret = async () => secret; const t = verify((await get(w.g.token)).ticket, secret); assert.deepEqual([t.eventId, t.guestId], [w.id, w.g.id]); assert.equal(t.purpose, 'plan');
  const fresh = await make(1), ask = await call('POST', `/api/g/${fresh.id}/voice`, { token: fresh.guests[0].token }); assert.equal(verify(ask.ticket, secret).purpose, 'rsvp');
});

test('deleting a book erases its voice notes, and can be pressed again if that fails', async () => {
  const w = await make(); process.env.AUDIO_BUCKET = 'b'; let keys = [`audio/${w.id}/r/a.mp3`, `audio/${w.id}/r/b.mp3`], broken = true; const log = console.error; console.error = () => {};
  deps.s3 = () => ({ send: async c => { if (c.constructor.name === 'ListObjectsV2Command') { assert.equal(c.input.Prefix, `audio/${w.id}/`); return { Contents: keys.slice(0, 1).map(Key => ({ Key })) }; } if (broken) return { Errors: [{}] }; keys = keys.filter(k => !c.input.Delete.Objects.some(o => o.Key === k)); return {}; } });
  assert.equal((await w.host('event.delete')).status, 500); console.error = log; assert.equal((await w.host()).status, 404); broken = false;
  assert.deepEqual(await w.host('event.delete'), { status: 200, deleted: true }); assert.deepEqual(keys, []); assert.deepEqual(await dump(w.id), []); assert.equal((await w.host('event.delete')).status, 404);
});

test('an unexpected error logs no tokens or details', async () => {
  const w = await planned(), lines = [], log = console.error; console.error = (...a) => lines.push(a.join(' ')); deps.state = async () => { throw new Error(`secret ${w.key} Test family`); };
  try { assert.deepEqual(await call('GET', `/api/e/${w.id}/outreach/${w.rid}`, { token: w.key }), { status: 500, error: 'Something broke on our side. Nothing was lost. Try again.' }); } finally { console.error = log; }
  assert.equal(lines.length, 1); assert.ok(!lines[0].includes(w.key) && !lines[0].includes('Test family')); assert.match(lines[0], /api\.js/);
});

test('only the guest page gets the microphone', () => { assert.match(pageHeaders(true)['permissions-policy'], /microphone=\(self\)/); assert.match(pageHeaders(false)['permissions-policy'], /microphone=\(\)/); assert.ok(!pageHeaders(false)['content-security-policy'].includes('media-src')); });

test('the risk score route scores a leg and refuses a bad one', async () => {
  const scored = await call('POST', '/api/risk/score', { body: { leg: { mode: 'flight', number: '6E2134', dep: '2026-12-26T06:30', arr: '2026-12-26T08:00', from: 'Delhi', to: 'Lucknow' } } });
  assert.equal(scored.status, 200); assert.ok(Number.isInteger(scored.score)); assert.ok(['low', 'medium', 'high'].includes(scored.band)); assert.ok(scored.reasons.length > 0);
  const ranked = await call('POST', '/api/risk/score', { body: { legs: [{ mode: 'road', dep: '2026-12-26T06:00' }, { mode: 'train', number: '12584', dep: '2026-12-26T21:00' }] } });
  assert.equal(ranked.ranked.length, 2);
  assert.equal((await call('POST', '/api/risk/score', { body: { leg: { mode: 'boat', dep: '2026-12-26T06:00' } } })).status, 400);
});

test('the overseas route gives a London guest pickup times in both zones, and refuses a guest without a zone', async () => {
  const event = { eventId: 'e1', tz: 'Asia/Kolkata', country: 'IN' }, guest = { guestId: 'g1', tz: 'Europe/London', country: 'GB', language: 'en' };
  const plan = await call('POST', '/api/risk/overseas', { body: { event, guest, pickup: '2026-12-26T11:00' } });
  assert.equal(plan.status, 200);
  assert.deepEqual(plan.times.pickup, { event: { tz: 'Asia/Kolkata', local: '2026-12-26T11:00' }, guest: { tz: 'Europe/London', local: '2026-12-26T05:30' } });
  assert.equal((await call('POST', '/api/risk/overseas', { body: { event, guest: { guestId: 'g1' } } })).status, 400);
  assert.equal((await call('GET', '/api/risk/overseas')).status, 404);
});

test('a host switches the event to another template over the API, and the guest sees the new words', async () => {
  const w = await make(1), before = await w.host(), next = before.template.en.choices.find(c => c.name !== before.event.template).name;
  const { id, keyHash, created, start, ...editable } = before.event, after = await w.host('event.save', { ...editable, template: next });
  assert.equal(after.event.template, next); assert.notEqual(after.template.en.words.invite, before.template.en.words.invite); assert.deepEqual(after.event.sessions, before.event.sessions);
  const g = await call('GET', '/api/g/' + w.id, { token: w.guests[0].token }); assert.equal(g.template.en.words.thanks, after.template.en.words.thanks); assert.ok(!('facts' in g.template.en));
  assert.equal((await w.host('event.save', { ...editable, template: 'nope' })).status, 400);
});
