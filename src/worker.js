import { DurableObject } from 'cloudflare:workers';
import { Book, Problem, newId, hash, mins } from './wedding.js';

const KEEP_DAYS = 90, MAX_BODY = 400_000;
const SECURITY = {
  'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff', 'x-robots-tag': 'noindex', 'strict-transport-security': 'max-age=31536000', 'permissions-policy': 'camera=(), microphone=(), geolocation=()'
};
const json = (body, status = 200) => Response.json(body, { status, headers: { ...SECURITY, 'cache-control': 'no-store' } });

// One object per wedding. It handles one change at a time, so two people can't take the same seat.
export class Wedding extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env); const kv = ctx.storage.kv;
    this.book = new Book({ get: k => kv.get(k), put: (k, v) => kv.put(k, v), delete: k => kv.delete(k), list: prefix => [...kv.list({ prefix })].map(([, v]) => v) });
  }
  async run(fn) { try { return { status: 200, body: await fn() }; } catch (e) { if (e instanceof Problem) return { status: e.status, body: { error: e.message } }; throw e; } }
  async keep() { await this.ctx.storage.setAlarm(mins(this.book.meta.start) * 60000 + KEEP_DAYS * 86400000); }
  async alarm() { await this.ctx.storage.deleteAll(); }
  // Writes, reads back and clears one value, to prove storage works. Only ever used on the object named "health".
  health() { const kv = this.ctx.storage.kv, t = Date.now(); kv.put('probe', t); const ok = kv.get('probe') === t; kv.delete('probe'); return ok; }
  create(details, id, keyHash) { return this.run(async () => { this.book.create(details, id, keyHash); await this.keep(); return { id }; }); }
  allow(keyHash) { if (!this.book.meta || this.book.meta.keyHash !== keyHash) throw new Problem(404, 'This book doesn’t open with that link. Check you copied all of it.'); }
  host(keyHash, type, data) {
    return this.run(async () => {
      this.allow(keyHash);
      if (type === 'wedding.delete') { await this.ctx.storage.deleteAlarm(); await this.ctx.storage.deleteAll(); return { deleted: true }; }
      if (type) this.ctx.storage.transactionSync(() => { try { this.book.act(type, data); } catch (e) { if (!(e instanceof Problem)) throw e; this.problem = e; } });
      if (this.problem) { const e = this.problem; this.problem = null; throw e; }
      if (type === 'wedding.save') await this.keep();
      return this.book.hostView();
    });
  }
  guest(token, type, data) { return this.run(() => { if (!this.book.meta) throw new Problem(404, 'This link doesn’t work. Ask the family for a new one.'); if (type) this.book.guestAct(token, type, data); return this.book.guestView(token); }); }
}

async function body(request) {
  if (!(request.headers.get('content-type') || '').startsWith('application/json')) throw new Problem(415, 'Send JSON.');
  const raw = await request.text(); if (raw.length > MAX_BODY) throw new Problem(413, 'That’s too much at once. Split the list in two.');
  try { const v = JSON.parse(raw); if (v && typeof v === 'object') return v; } catch {} throw new Problem(400, 'That didn’t arrive properly. Try again.');
}

async function api(request, env, path) {
  const who = request.headers.get('cf-connecting-ip') || 'local', post = request.method === 'POST';
  if (!post && request.method !== 'GET') throw new Problem(405, 'Not allowed.');
  if (!(await env.API_LIMIT.limit({ key: who })).success) throw new Problem(429, 'Too many requests. Wait a minute and try again.');
  if (path === '/api/weddings' && post) {
    if (!(await env.CREATE_LIMIT.limit({ key: who })).success) throw new Problem(429, 'Too many new books. Wait a minute and try again.');
    const id = newId(12), key = newId(32), r = await env.WEDDINGS.getByName(id).create(await body(request), id, await hash(key));
    return json(r.status === 200 ? { id, key } : r.body, r.status);
  }
  if (path === '/api/health' && !post) { const ok = await env.WEDDINGS.getByName('health').health(); return json({ ok, storage: ok }, ok ? 200 : 503); }
  const m = path.match(/^\/api\/(w|g)\/([a-z2-9]{12})$/); if (!m) throw new Problem(404, 'Not found.');
  const token = (request.headers.get('authorization') || '').replace(/^Bearer /, ''); if (!/^[a-z2-9]{20,32}$/.test(token)) throw new Problem(404, 'This link is incomplete. Copy all of it and try again.');
  const { type, data } = post ? await body(request) : {}, book = env.WEDDINGS.getByName(m[2]);
  if (post && typeof type !== 'string') throw new Problem(400, 'Unknown action.');
  const r = m[1] === 'w' ? await book.host(await hash(token), type, data) : await book.guest(token, type, data);
  return json(r.body, r.status);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      try { return await api(request, env, url.pathname); }
      catch (e) { if (e instanceof Problem) return json({ error: e.message }, e.status); console.error(e); return json({ error: 'Something broke on our side. Nothing was lost. Try again.' }, 500); }
    }
    const page = /^\/w\/[a-z2-9]{12}\/?$/.test(url.pathname) ? '/host' : /^\/g\/[a-z2-9]{12}\/?$/.test(url.pathname) ? '/guest' : '/404';
    const r = await env.ASSETS.fetch(new Request(new URL(page, url), { headers: request.headers })), out = new Response(r.body, { status: page === '/404' ? 404 : r.status, headers: r.headers });
    for (const [k, v] of Object.entries(SECURITY)) out.headers.set(k, v); return out;
  }
};
