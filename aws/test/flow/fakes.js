// A small pretend AWS that runs on virtual time, so the real handlers can be crashed, repeated and reordered thousands of times.
import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { marshall } from '@aws-sdk/util-dynamodb';

export const random = seed => () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const fault = (name, more) => Object.assign(new Error(name), { name, ...more }), clone = v => v === undefined ? v : structuredClone(v);

// The parts of DynamoDB's expression language these modules use.
function evaluate(text, item, names = {}, values = {}) {
  const words = text.match(/[#:]?\w+(?:\.[#\w]+)*|<>|[=(),]/g); let i = 0; const next = () => words[i++], peek = () => words[i], want = w => { if (next() !== w) throw new Error(`Expected ${w} in ${text}`); };
  const path = w => w.split('.').reduce((v, p) => v?.[p[0] === '#' ? names[p] : p], item);
  const value = () => { const w = next(); if (w[0] === ':') { if (!(w in values)) throw fault('ValidationException', { w }); return values[w]; } return path(w); };
  const one = () => {
    if (peek() === 'NOT') { next(); return !one(); } if (peek() === '(') { next(); const v = or(); want(')'); return v; }
    if (/^attribute_/.test(peek())) { const f = next(); want('('); const v = path(next()); want(')'); return (v !== undefined) === (f === 'attribute_exists'); }
    const a = value(), op = next(); if (op === '=') return a === value(); if (op === '<>') return a !== value();
    if (op === 'IN') { want('('); const l = [value()]; while (peek() === ',') { next(); l.push(value()); } want(')'); return l.includes(a); } throw new Error('Unknown ' + op);
  };
  const and = () => { let v = one(); while (peek() === 'AND') { next(); const r = one(); v = v && r; } return v; }, or = () => { let v = and(); while (peek() === 'OR') { next(); const r = and(); v = v || r; } return v; };
  const out = or(); if (i !== words.length) throw new Error('Left over in ' + text); return out;
}
function apply(text, old, names = {}, values = {}) {
  const item = clone(old), name = w => w[0] === '#' ? names[w] : w;
  for (const [, verb, rest] of text.matchAll(/\b(SET|ADD|REMOVE|DELETE)\s+(.*?)(?=\s+(?:SET|ADD|REMOVE|DELETE)\s|$)/g)) for (const part of rest.split(/,\s*(?![^(]*\))/)) {
    const [k, ...r] = part.trim().split(/\s+/), key = name(k), to = r.join(' ');
    if (verb === 'REMOVE') delete item[key];
    else if (verb === 'SET') { const m = to.match(/^= if_not_exists\(([#\w]+), (:\w+)\)$/); const v = m ? old[name(m[1])] ?? values[m[2]] : values[to.slice(2)]; if (v === undefined) throw fault('ValidationException', { part }); item[key] = clone(v); }
    else if (verb === 'ADD') { const v = values[to]; item[key] = v instanceof Set ? new Set([...(old[key] || []), ...v]) : (old[key] || 0) + v; }
    else { const left = new Set([...(old[key] || [])].filter(x => !values[to].has(x))); if (left.size) item[key] = left; else delete item[key]; }
  }
  return item;
}

export class World {
  constructor(seed, { crash = 0, error = 0, wild = false } = {}) { Object.assign(this, { rnd: random(seed), crash, error, wild, time: Date.now(), events: [], seq: 0, db: new Map(), s3: new Map(), logs: [], feeds: [], onWrite: () => {}, onExpire: () => {}, calls: {}, sent: [], runs: new Map(), tasks: new Map(), ctx: new AsyncLocalStorage() }); }
  at(ms, fn) { const t = this.time + Math.max(0, ms); let lo = 0, hi = this.events.length; while (lo < hi) { const m = (lo + hi) >> 1; if (this.events[m].t > t) lo = m + 1; else hi = m; } this.events.splice(lo, 0, { t, fn }); } // latest first
  sleep(ms) { return new Promise(r => this.at(ms, r)); }
  async run(until = Infinity) {
    const tick = () => new Promise(r => setImmediate(r)); await tick();
    while (this.events.length) { if (this.events.at(-1).t > until) return; const e = this.events.pop(); this.time = Math.max(this.time, e.t); e.fn(); await tick(); }
  }
  // Every outside call takes a little while, may be refused, and is a moment at which the function can die: before or after it took effect.
  async call(kind, effect) {
    this.calls[kind] = (this.calls[kind] || 0) + 1;
    const c = this.ctx.getStore(), die = () => { c.dead = true; c.kill(); return new Promise(() => {}); }; if (c?.dead) return new Promise(() => {});
    await this.sleep(1 + this.rnd() * (this.wild ? 400 : 8)); if (c?.dead) return new Promise(() => {});
    if (c?.mortal && this.rnd() < this.crash / 2) return die();
    if (c?.mortal && this.rnd() < this.error) throw fault('ServiceUnavailable');
    const v = effect(); if (c?.mortal && this.rnd() < this.crash / 2) return die();
    await this.sleep(this.rnd() * 4); if (c?.dead) return new Promise(() => {}); return v;
  }
  // Runs a Lambda. Resolves to { ok } or { died }.
  invoke(handler, event, seconds = 30) {
    return new Promise(done => { const c = { mortal: true, kill: () => done({ died: true }) }; this.at(seconds * 1000, () => { if (!c.over) { c.dead = true; done({ died: true }); } }); this.ctx.run(c, () => handler(clone(event)).then(ok => { c.over = true; done({ ok }); }, error => { c.over = true; done({ error }); })); });
  }

  // DynamoDB
  key = k => k.pk + '|' + k.sk;
  put(k, item, now) { const old = this.db.get(k); if (item) this.db.set(k, item); else this.db.delete(k); if (!item && !old) return; this.onWrite(k, old, item); const [pk, sk] = k.split(/\|(.*)/s); const rec = { eventName: !item ? 'REMOVE' : old ? 'MODIFY' : 'INSERT', dynamodb: { Keys: marshall({ pk, sk }), SequenceNumber: String(++this.seq), ...(item && { NewImage: marshall(clone(item), { removeUndefinedValues: true }) }) } }; for (const f of this.feeds) f(rec, sk); }
  ok(x, old) { return !x.ConditionExpression || evaluate(x.ConditionExpression, old || {}, x.ExpressionAttributeNames, x.ExpressionAttributeValues); }
  one(type, x) {
    const k = this.key(x.Key || x.Item), old = this.db.get(k);
    if (type === 'Put') return [k, clone(x.Item)]; if (type === 'Delete') return [k, undefined]; if (type === 'ConditionCheck') return null;
    return [k, apply(x.UpdateExpression, old || clone(x.Key), x.ExpressionAttributeNames, x.ExpressionAttributeValues)];
  }
  ddb = async command => {
    const x = command.input, type = command.constructor.name.replace('Command', '');
    return this.call('ddb', () => {
      if (type === 'Get') return { Item: clone(this.db.get(this.key(x.Key))) };
      if (type === 'Query') { const v = x.ExpressionAttributeValues; return { Items: [...this.db.values()].filter(i => i.pk === v[':p'] && (!v[':s'] || i.sk.startsWith(v[':s']))).sort((a, b) => a.sk < b.sk ? -1 : 1).map(clone) }; }
      if (type === 'BatchWrite') { for (const l of Object.values(x.RequestItems)) for (const r of l) this.put(this.key(r.DeleteRequest.Key)); return {}; }
      if (type === 'TransactWrite') {
        if (x.TransactItems.length > 100) throw fault('ValidationException'); if (this.rnd() < this.error * 2) throw fault('TransactionCanceledException', { CancellationReasons: x.TransactItems.map((_, i) => ({ Code: i ? 'None' : 'TransactionConflict' })) });
        const all = x.TransactItems.map(t => Object.entries(t)[0]), reasons = all.map(([, y]) => ({ Code: this.ok(y, this.db.get(this.key(y.Key || y.Item))) ? 'None' : 'ConditionalCheckFailed' }));
        if (reasons.some(r => r.Code !== 'None')) throw fault('TransactionCanceledException', { CancellationReasons: reasons });
        for (const w of all.map(([t, y]) => this.one(t, y))) if (w) this.put(...w); return {};
      }
      const old = this.db.get(this.key(x.Key || x.Item)); if (!this.ok(x, old)) throw fault('ConditionalCheckFailedException');
      const w = this.one(type, x); this.put(...w); return { Attributes: clone(w[1]) };
    });
  };

  // DynamoDB stream -> Lambda: at least once, in odd batches and, if wild, out of order.
  stream(handler, wants, tries = 10) {
    let waiting = [], busy = false;
    const pump = async () => {
      if (busy || !waiting.length) return; busy = true; await this.sleep(this.rnd() * 300);
      let batch = waiting.splice(0, 1 + Math.floor(this.rnd() * 10)); if (this.wild) batch.sort(() => this.rnd() - .5);
      for (let n = 0; batch.length && n <= tries; n++) { const r = await this.invoke(handler, { Records: batch }); if (r.ok) { const f = r.ok.batchItemFailures[0]; if (!f) { if (this.rnd() < .1 && n < tries) continue; break; } batch = batch.slice(batch.findIndex(b => b.dynamodb.SequenceNumber === f.itemIdentifier)); } await this.sleep(Math.min(60_000, 200 * 2 ** n)); }
      busy = false; pump();
    };
    this.feeds.push((rec, sk) => { if (!wants(rec, sk)) return; const r = { ...rec, eventSource: 'aws:dynamodb' }; if (this.wild && this.rnd() < .2 && waiting.length) waiting.splice(Math.floor(this.rnd() * waiting.length), 0, r); else waiting.push(r); if (this.rnd() < .05) waiting.push(r); pump(); });
  }

  // SQS FIFO -> Lambda
  queue({ handler, batch = 5, hidden = 120, most = 10, dead, seconds = 20 }) {
    const q = { list: [], seen: new Map(), handles: new Map() };
    q.send = ({ body, group, dedupe }) => { if (q.seen.get(dedupe) > this.time) return; q.seen.set(dedupe, this.time + 300_000); q.list.push({ id: 'm' + this.seq++, body, group, dedupe, count: 0, from: 0 }); this.sent.push(body); this.at(5, poll); };
    q.hide = (handle, s) => { const m = q.handles.get(handle); if (m) { m.from = this.time + s * 1000; this.at(s * 1000 + 1, poll); } };
    const poll = async () => {
      const got = [], busy = new Set(); // a group with a hidden message waits
      for (const m of [...q.list]) { if (m.from > this.time || busy.has(m.group)) { busy.add(m.group); continue; } if (m.count >= most) { q.list.splice(q.list.indexOf(m), 1); dead?.send({ ...m }); continue; } if (got.length < batch) got.push(m); }
      if (!got.length) return; for (const m of got) { m.count++; m.from = this.time + hidden * 1000; m.handle = 'h' + this.seq++; q.handles.set(m.handle, m); this.at(hidden * 1000 + 1, poll); }
      this.at(1, poll);
      const r = await this.invoke(handler, { Records: got.map(m => ({ messageId: m.id, receiptHandle: m.handle, body: m.body, eventSource: 'aws:sqs', attributes: { ApproximateReceiveCount: String(m.count) } })) }, seconds);
      const failed = r.ok ? new Set(r.ok.batchItemFailures.map(f => f.itemIdentifier)) : null;
      for (const m of got) if (failed && !failed.has(m.id)) { if (this.rnd() < .05) q.hide(m.handle, 3); else { q.list.splice(q.list.indexOf(m), 1); this.at(1, poll); } }
    };
    return q;
  }

  // Step Functions: runs the real definition file. Only the features it uses.
  machine({ queue, settle }) {
    const spec = JSON.parse(readFileSync(new URL('../../src/flow/definition.asl.json', import.meta.url)));
    const path = (p, d, c) => (p.startsWith('$$') ? p.slice(3) : p.slice(2)).split('.').filter(Boolean).reduce((v, k) => v[k], p.startsWith('$$') ? c : d);
    const call = (s, d, c) => { const m = s.match(/^States\.(\w+)\((.*)\)$/); if (!m) return path(s, d, c); const a = m[2].split(/,\s*/).map(x => x[0] === "'" ? x.slice(1, -1) : path(x, d, c)); if (m[1] === 'Hash') return createHash('sha256').update(a[0]).digest('hex'); let i = 1; return a[0].replace(/\{\}/g, () => a[i++]); };
    const fill = (o, d, c) => Object.fromEntries(Object.entries(o).map(([k, v]) => k.endsWith('.$') ? [k.slice(0, -2), call(v, d, c)] : [k, v && typeof v === 'object' ? fill(v, d, c) : v]));
    const task = async (s, d) => {
      if (s.Resource.includes('lambda')) { const r = await this.invoke(settle, fill(s.Parameters.Payload, d, {}), s.TimeoutSeconds); if (!r.ok) throw fault('Lambda.Unknown'); return { Payload: r.ok }; }
      const Token = 'token-' + this.seq++, t = { began: this.time, ...d }; this.tasks.set(Token, t); const p = fill(s.Parameters, d, { Task: { Token } });
      if (this.rnd() < this.error) { t.over = true; throw fault('SQS.ServiceUnavailable'); }
      const wait = new Promise((res, rej) => { t.done = () => { t.over = t.answered = true; res({}); }; this.at(path(s.TimeoutSecondsPath, d) * 1000, () => { if (!t.over) { t.over = t.expired = true; this.onExpire(t); rej(fault('States.Timeout')); } }); });
      queue.send({ body: JSON.stringify(p.MessageBody), group: p.MessageGroupId, dedupe: p.MessageDeduplicationId }); return wait;
    };
    const play = async (m, d) => {
      for (let name = m.StartAt; ;) {
        const s = m.States[name]; let out = s.Result, next = s.Next, used = new Map(); await this.sleep(1 + this.rnd() * 50);
        if (s.Type !== 'Pass') for (;;) try { out = s.Type === 'Map' ? await Promise.all(path(s.ItemsPath, d).map(Value => play(s.ItemProcessor, fill(s.ItemSelector, d, { Map: { Item: { Value } } })))) : await task(s, d); break; } catch (e) {
          const hit = l => l?.find(r => r.ErrorEquals.some(x => x === 'States.ALL' || x === e.name)), r = hit(s.Retry), n = used.get(r) || 0;
          if (r && n < r.MaxAttempts) { used.set(r, n + 1); await this.sleep(1000 * this.rnd() * Math.min(r.MaxDelaySeconds, r.IntervalSeconds * r.BackoffRate ** n)); continue; }
          const c = hit(s.Catch); if (!c) throw e; next = c.Next; out = null; break;
        }
        if (out && s.ResultSelector) out = {}; if (out && s.OutputPath) out = path(s.OutputPath, out); if (s.ResultPath === null || out === null) out = d; if (!next) return out; d = out; name = next;
      }
    };
    this.sfn = { send: ({ input: { taskToken } }) => this.call('sfn', () => { const t = this.tasks.get(taskToken); if (!t) throw fault('InvalidToken'); if (t.over) throw fault('TaskTimedOut'); t.done(); return {}; }) };
    this.starter = { send: ({ input: { name, input } }) => this.call('sfn', () => { if (this.runs.has(name)) { if (this.runs.get(name).input === input && this.runs.get(name).state === 'running') return {}; throw fault('ExecutionAlreadyExists'); } const run = { input, state: 'running', began: this.time }; this.runs.set(name, run); this.ctx.exit(() => play(spec, JSON.parse(input)).then(o => Object.assign(run, { state: 'done', output: o, ended: this.time }), e => Object.assign(run, { state: 'failed', error: e.name, ended: this.time }))); return {}; }) };
  }
  polly = { send: async ({ input }) => { this.calls.polly = (this.calls.polly || 0) + 1; await this.sleep(20); return { AudioStream: { transformToByteArray: async () => Buffer.from(input.Text) } }; } };
  bucket = { send: c => this.call('s3', () => { const { Key, Body, Metadata } = c.input; if (c.constructor.name === 'PutObjectCommand') this.s3.set(Key, { text: String(Body), option: Metadata.option }); else this.s3.delete(Key); return {}; }) };
}
