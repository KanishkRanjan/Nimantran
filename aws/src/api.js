// Who is calling? CloudFront sits in front, so API Gateway's sourceIp is CloudFront's own address, and
// anything in X-Forwarded-For can be made up by the caller. INFRA must therefore set up, for /api/*:
//   1. a viewer-request CloudFront Function that overwrites the header  x-viewer-ip = event.viewer.ip
//   2. a custom origin header  x-origin-secret  with a random value, also given to this function as env ORIGIN_SECRET
//   3. an origin request policy that forwards viewer headers except Host (AllViewerExceptHostHeader), caching off
// x-viewer-ip counts only when the secret matches. Anyone calling API Gateway directly is counted by their real address.
// The secret guards nothing but these limits. Without it, strangers behind one CloudFront address share a limit.
import { createHash, randomUUID } from 'node:crypto';
import { GetCommand, PutCommand, DeleteCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { S3Client, GetObjectCommand, ListObjectsV2Command, DeleteObjectsCommand } from '@aws-sdk/client-s3';
import { SecretsManagerClient, GetSecretValueCommand } from '@aws-sdk/client-secrets-manager';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Problem, hash } from '../../src/event.js';
import { read, change, createBook, removeBook, ddb, TABLE } from './store.js';
import { routes as mapsRoutes } from './maps/routes.js';
import { routes as riskRoutes } from './risk/routes.js';
import { routes as arrivalRoutes } from './maps/arrival-routes.js';
import { routes as pickupRoutes } from './maps/pickups-routes.js';
import { routes as weatherRoutes } from './risk/weather-routes.js';
import { routes as clashRoutes } from './intake/clash-routes.js';

const MAX_BODY = 400_000, AUDIO_SECONDS = 300, RISK_PER_MINUTE = 30;
const HEADERS = {
  'content-type': 'application/json', 'cache-control': 'no-store',
  'content-security-policy': "default-src 'none'; frame-ancestors 'none'", 'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff',
  'x-robots-tag': 'noindex', 'strict-transport-security': 'max-age=31536000', 'permissions-policy': 'camera=(), microphone=(), geolocation=()'
};
export const json = (body, statusCode = 200) => ({ statusCode, headers: HEADERS, body: JSON.stringify(body) });
const NO_BOOK = 'This book doesn’t open with that link. Check you copied all of it.', NO_GUEST = 'This link doesn’t work. Ask the family for a new one.';

let s3, secrets; const known = {};
// Loaded only when needed. Tests swap these.
export const deps = {
  state: () => import('./flow/state.js'), ticket: () => import('../voice/ticket.js'), s3: () => s3 ||= new S3Client({}), presign: getSignedUrl,
  async secret(SecretId) {
    if (!(known[SecretId]?.until > Date.now())) known[SecretId] = { until: Date.now() + 300_000, value: (await (secrets ||= new SecretsManagerClient({})).send(new GetSecretValueCommand({ SecretId }))).SecretString };
    return known[SecretId].value;
  }
};

// One person on IPv6 usually has a whole /64 to themselves, so count that as one caller.
const net = ip => { if (!ip.includes(':') || ip.includes('.')) return ip; const [a, b] = ip.split('::').map(s => s.split(':').filter(Boolean)); return [...a, ...(b ? Array(Math.max(0, 8 - a.length - b.length)).fill('0').concat(b) : [])].slice(0, 4).map(h => parseInt(h, 16).toString(16)).join(':'); };
export function caller(event) {
  const secret = process.env.ORIGIN_SECRET, h = event.headers || {};
  return net((secret && h['x-origin-secret'] === secret && h['x-viewer-ip']) || event.requestContext?.http?.sourceIp || 'local');
}
export async function allowed(who, name, limit) {
  const minute = Math.floor(Date.now() / 60000), pk = 'L#' + createHash('sha256').update(who).digest('hex').slice(0, 32);
  const r = await ddb.send(new UpdateCommand({ TableName: TABLE, Key: { pk, sk: `L#${name}#${minute}` }, UpdateExpression: 'ADD n :one SET #t = :t', ExpressionAttributeNames: { '#t': 'ttl' }, ExpressionAttributeValues: { ':one': 1, ':t': (minute + 5) * 60 }, ReturnValues: 'UPDATED_NEW' }));
  return r.Attributes.n <= limit;
}

export function body(event) {
  if (!(event.headers?.['content-type'] || '').startsWith('application/json')) throw new Problem(415, 'Send JSON.');
  const raw = event.isBase64Encoded ? Buffer.from(event.body || '', 'base64').toString() : event.body || ''; if (raw.length > MAX_BODY) throw new Problem(413, 'That’s too much at once. Split the list in two.');
  try { const v = JSON.parse(raw); if (v && typeof v === 'object') return v; } catch {} throw new Problem(400, 'That didn’t arrive properly. Try again.');
}

// Writes, reads back and clears one value, to prove storage works.
async function health() {
  const Key = { pk: 'L#health', sk: 'L#' + randomUUID() }, t = Date.now();
  await ddb.send(new PutCommand({ TableName: TABLE, Item: { ...Key, t, ttl: Math.floor(t / 1000) + 300 } }));
  const ok = (await ddb.send(new GetCommand({ TableName: TABLE, Key, ConsistentRead: true }))).Item?.t === t; await ddb.send(new DeleteCommand({ TableName: TABLE, Key }));
  return json({ ok, storage: ok, aws: true, voice: !!process.env.VOICE_SECRET_ARN, live: process.env.LIVE === 'on', map: process.env.MAP_STYLE || null, helpline: process.env.HELPLINE === 'on', arrivals: !!process.env.TRACKER }, ok ? 200 : 503);
}

async function eraseAudio(id) {
  const Bucket = process.env.AUDIO_BUCKET; if (!Bucket) return;
  for (;;) {
    const { Contents = [] } = await deps.s3().send(new ListObjectsV2Command({ Bucket, Prefix: `audio/${id}/` })); if (!Contents.length) return;
    const { Errors } = await deps.s3().send(new DeleteObjectsCommand({ Bucket, Delete: { Quiet: true, Objects: Contents.map(o => ({ Key: o.Key })) } })); if (Errors?.length) throw new Error('Some voice notes could not be deleted');
  }
}

// Some refusals still save something, such as a refreshed draft plan, so the Problem is passed out rather than thrown.
async function act(id, missing, type, view, fn) {
  if (!type) return read(id, view, { missing });
  const { problem, result } = await change(id, b => { view(b, true); try { fn(b); } catch (e) { if (!(e instanceof Problem)) throw e; return { problem: e }; } return { result: view(b) }; }, { missing });
  if (problem) throw problem; return result;
}
const opens = keyHash => b => { if (b.meta.keyHash !== keyHash) throw new Problem(404, NO_BOOK); };

async function host(id, keyHash, type, data) {
  if (type === 'event.delete') { await removeBook(id, { keyHash, missing: NO_BOOK, cleanup: () => eraseAudio(id) }); return { deleted: true }; }
  return act(id, NO_BOOK, type, (b, checkOnly) => { opens(keyHash)(b); return checkOnly || b.hostView(); }, b => b.act(type, data));
}
const guest = (id, token, type, data) => act(id, NO_GUEST, type, (b, checkOnly) => checkOnly || b.guestView(token), b => b.guestAct(token, type, data));

// A voice note is offered only while it still describes the route this household holds.
async function audio(id, token) {
  const g = await read(id, b => b.byToken(token), { missing: NO_GUEST }), Bucket = process.env.AUDIO_BUCKET; if (!Bucket || !g.plan?.option) return { url: null };
  const state = await deps.state(); if ((await state.row(id, g.plan.replan, g.id))?.note !== g.plan.option) return { url: null };
  return { url: await deps.presign(deps.s3(), new GetObjectCommand({ Bucket, Key: state.audioKey(id, g.plan.replan, g.id) }), { expiresIn: AUDIO_SECONDS }) };
}
async function voice(id, token) {
  const g = await read(id, b => b.byToken(token), { missing: NO_GUEST }); if (!process.env.VOICE_SECRET_ARN) return { ticket: null };
  return { ticket: await (await deps.ticket()).sign({ eventId: id, guestId: g.id, purpose: g.plan ? 'plan' : 'rsvp' }, await deps.secret(process.env.VOICE_SECRET_ARN)) };
}

async function api(event) {
  const method = event.requestContext.http.method, post = method === 'POST', path = event.rawPath, who = caller(event);
  if (!post && method !== 'GET') throw new Problem(405, 'Not allowed.');
  if (!await allowed(who, 'api', 240)) throw new Problem(429, 'Too many requests. Wait a minute and try again.');
  if (path === '/api/events' && post) {
    if (!await allowed(who, 'new', 8)) throw new Problem(429, 'Too many new books. Wait a minute and try again.');
    return json(await createBook(body(event)));
  }
  if (path === '/api/health' && !post) return health();
  const risk = riskRoutes[`${method} ${path}`];
  if (risk && post) {
    if (!await allowed(who, 'risk', RISK_PER_MINUTE)) throw new Problem(429, 'Too many requests. Wait a minute and try again.');
    return json(await risk(body(event)));
  }
  for (const r of [...mapsRoutes, ...pickupRoutes, ...weatherRoutes, ...clashRoutes]) { const p = r.method === method && path.match(r.path); if (p && r.limit && !await allowed(who, ...r.limit)) throw new Problem(429, 'Too many requests. Wait a minute and try again.'); if (p) return json(await r.run({ params: p.slice(1), token: (event.headers?.authorization || '').replace(/^Bearer /, ''), body: post ? body(event) : {} })); }
  for (const r of arrivalRoutes) { const p = r.method === method && path.match(r.path); if (p) return json(await r.run({ params: p.slice(1), token: (event.headers?.authorization || '').replace(/^Bearer /, ''), body: post ? body(event) : {} })); }
  const m = path.match(/^\/api\/(e|g)\/([a-z2-9]{12})(?:\/(audio|voice|outreach\/([a-z2-9]{8})(\/crash)?))?$/), extra = m?.[3]?.split('/')[0];
  if (!m || (extra && ((extra === 'outreach') !== (m[1] === 'e') || post !== (extra === 'voice' || !!m[5])))) throw new Problem(404, 'Not found.');
  const id = m[2], token = (event.headers?.authorization || '').replace(/^Bearer /, ''); if (!/^[a-z2-9]{20,32}$/.test(token)) throw new Problem(404, 'This link is incomplete. Copy all of it and try again.');
  if (extra === 'audio') return json(await audio(id, token));
  if (extra === 'voice') return json(await voice(id, token));
  if (extra) {
    const keyHash = await hash(token), on = m[5] && body(event).on; if (m[5] && typeof on !== 'boolean') throw new Problem(400, 'Say on or off.');
    await read(id, b => { opens(keyHash)(b); b.replan(m[4]); }, { missing: NO_BOOK });
    const state = await deps.state(); if (!m[5]) return json(await state.listOutreach(id, m[4]));
    await state.setCrash(id, m[4], on); return json({ on });
  }
  const { type, data } = post ? body(event) : {}; if (post && typeof type !== 'string') throw new Problem(400, 'Unknown action.');
  return json(m[1] === 'e' ? await host(id, await hash(token), type, data) : await guest(id, token, type, data));
}

export async function handler(event) {
  try { return await api(event); } catch (e) {
    if (e instanceof Problem) return json({ error: e.message }, e.status);
    // Error messages can quote what was being saved, so only the kind of error and where it happened are logged.
    console.error(JSON.stringify({ error: e?.name, status: e?.$metadata?.httpStatusCode, reasons: e?.CancellationReasons?.map(r => r.Code), request: event.requestContext?.requestId, at: String(e?.stack).split('\n').filter(l => /^\s+at /.test(l)).slice(0, 6).map(l => l.trim()) }));
    return json({ error: 'Something broke on our side. Nothing was lost. Try again.' }, 500);
  }
}
