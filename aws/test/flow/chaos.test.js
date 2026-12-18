// The headline claim: crash it anywhere, in any order, and no household is missed.
// Real handlers, real book, real state machine file, pretend AWS. SEEDS=2000 for a long run, FROM=500 to start elsewhere, SEED=17 to replay one.
import { test } from 'node:test'; import assert from 'node:assert/strict'; import { build, within, sampleEvent, state, store, HOUR } from './helpers.js';
const RANK = { queued: 0, preparing: 1, ready: 2 }, { FINAL, isFinal } = state, seeds = process.env.SEED ? [Number(process.env.SEED)] : Array.from({ length: Number(process.env.SEEDS) || 60 }, (_, i) => i + (Number(process.env.FROM) || 1));
const planIn = (w, eventId, guestId) => w.db.get(`E#${eventId}|${store.shard(guestId)}`)?.data[guestId]?.plan;

export async function storm(seed) {
  const wild = seed % 3 === 0, w = build(seed, { crash: [0, .02, .06][seed % 3 === 2 ? 2 : 1], error: .02, wild }), was = new Map(), wrong = [], erased = new Set();
  // Watch every single write.
  w.onWrite = (k, old, item) => {
    const [pk, sk] = k.split(/\|(.*)/s), id = pk.slice(2);
    if (sk.startsWith('G#')) for (const g of Object.values(item?.data || {})) if (g.plan) was.set(`${g.plan.replan}#${g.id}#${g.plan.state}`, w.time);
    if (!sk.startsWith('O#') || !item) return;
    if (erased.has(id)) wrong.push('written after the book was erased: ' + sk);
    if (old && isFinal(old) && old.state !== item.state) wrong.push(`final state changed: ${sk} ${old.state} -> ${item.state}`);
    if (old && !isFinal(old) && !isFinal(item) && RANK[item.state] < RANK[old.state]) wrong.push('went backwards: ' + sk);
    if (isFinal(item) && old?.state !== item.state) {
      const p = planIn(w, id, item.guestId), mine = p?.replan === item.replanId;
      if (['confirmed', 'help'].includes(item.state) && !was.has(`${item.replanId}#${item.guestId}#${item.state}`)) wrong.push('made up an answer: ' + sk);
      if (['noreply', 'failed'].includes(item.state) && ['timeout', 'novoice'].includes(item.why) && mine && ['confirmed', 'help'].includes(p.state)) wrong.push(`${sk} answered ${p.state} but was marked ${item.state}`);
    }
  };
  // Nobody who answered keeps a task waiting until the timeout.
  w.onExpire = t => { const r = w.db.get(`E#${t.eventId}|O#${t.replanId}#${t.guestId}`); if (r && isFinal(r) && r.updatedAt < w.time - 1200_000) wrong.push(`${t.guestId} was ${r.state} but the task kept waiting`); };
  if (seed % 7 === 0) { const ok = w.polly; let n = 0; state.io.polly = { send: c => ++n % 5 ? Promise.reject(Object.assign(new Error('busy'), { name: 'ThrottlingException' })) : ok.send(c) }; }
  const books = [], plans = [];
  await within(w, async () => {
    const r = w.rnd, some = l => l[Math.floor(r() * l.length)], act = (b, fn) => w.change(b.id, fn).catch(e => { if (!e.status) throw e; });
    for (let i = 0; i < 2; i++) { const b = await sampleEvent(w, 2 + Math.floor(r() * 9), some(['hi', 'en']), [some([4, 60]), 60]); books.push(b); }
    await Promise.all(books.map(async (b, bi) => {
      const approve = async () => { const x = await b.approve().catch(e => { if (!e.status) throw e; }); if (x) plans.push([b.id, x]); return x; };
      await w.sleep(r() * 2000); const first = await approve(); const spread = some([500, 5_000, 120_000, 8 * HOUR]);
      const doings = Array.from({ length: 4 + Math.floor(r() * 14) }, async () => {
        await w.sleep(r() * spread); const g = some(await b.guests().catch(() => [])); if (!g) return; const x = r();
        if (x < .5) await act(b, k => { const n = k.guest(g.id); k.guestAct(n.token, 'confirm', { option: n.plan?.option }); });
        else if (x < .65) await act(b, k => k.guestAct(g.token, 'help'));
        else if (x < .75) await act(b, k => k.act('plan.assign', { id: g.id, option: some(['o1', 'o2']) }));
        else if (x < .8) await act(b, k => k.act('guest.remove', { id: g.id }));
        else if (x < .85) await act(b, k => k.guestAct(g.token, 'rsvp', { rsvp: 'no' }));
        else if (x < .9) await act(b, k => k.guestAct(g.token, 'arrived'));
        else if (x < .95 && first) await state.setCrash(b.id, first, true).catch(() => {});
        else await approve();
      });
      // A crowd answering at the very second the run gives up on them.
      if (first && seed % 2) doings.push((async () => {
        await w.sleep(6 * HOUR - 4000); for (const g of await b.guests().catch(() => [])) if (r() < .6) w.sleep(r() * 12_000).then(() => act(b, k => { const n = k.guest(g.id); k.guestAct(n.token, 'confirm', { option: n.plan?.option }); })); await w.sleep(60_000);
      })());
      if (seed % 5 === 0 && bi === 0) doings.push((async () => { await w.sleep(r() * spread); await store.removeBook(b.id); erased.add(b.id); })());
      await Promise.all(doings);
    }));
    await w.sleep(30 * HOUR);
  });
  assert.deepEqual(wrong, []);
  for (const b of books) if (erased.has(b.id)) assert.deepEqual([...w.db.keys()].filter(k => k.startsWith('E#' + b.id) && !k.endsWith('|META')), [], 'an erased book left something behind');
  for (const [id, rid] of plans.filter(([id]) => !erased.has(id))) {
    const ids = w.db.get(`E#${id}|OUT#${rid}`).guestIds, seen = await within(w, () => state.listOutreach(id, rid));
    assert.deepEqual(seen.households.map(h => h.guestId).sort(), [...ids].sort(), 'a household is missing from the list');
    for (const g of ids) { const row = w.db.get(`E#${id}|O#${rid}#${g}`); assert.ok(row && FINAL.includes(row.state), `${g} was left ${row?.state}; run ${JSON.stringify({ ...w.runs.get(`${id}-${rid}`), input: 0 })}; ${w.logs.slice(-6)}`); assert.ok(!row.tokens, 'a task token was left behind'); }
    assert.equal(seen.running, false);
  }
  for (const [name, x] of w.runs) assert.equal(x.state, 'done', name + ' ' + x.error);
  // Nothing private may travel outside the table.
  const outside = JSON.stringify([w.sent, w.logs, [...w.runs.values()]]); const leak = outside.match(/.{30}(Secretname|98111\d{5}|Meera|Sharma)/); assert.ok(!leak, 'a name or number leaked: ' + leak?.[0]);
  return { w, plans };
}
test(`${seeds.length} storms: crashes, refusals, repeats, reordering, removals, second plans and erased books`, async () => {
  const total = { households: 0, confirmed: 0, help: 0, noreply: 0, failed: 0 };
  for (const seed of seeds) try { const { w } = await storm(seed); for (const i of w.db.values()) if (i.sk.startsWith('O#')) { total.households++; total[i.state]++; } } catch (e) { e.message = `seed ${seed}: ${e.message}`; throw e; }
  console.log(JSON.stringify(total)); if (seeds.length > 20) for (const k of ['confirmed', 'help', 'noreply']) assert.ok(total[k] > 0, 'the storms never reached ' + k);
});
