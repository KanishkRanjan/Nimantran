import { test } from 'node:test'; import assert from 'node:assert/strict'; import * as N from '../web/engine.js'; import { LONG_ROAD } from '../web/plan.js';
const sum = a => a.reduce((n, h) => n + h.size, 0);
function run(seed, train, crash) {
  const r = new N.Replan(N.makeWedding(seed), train, seed); r.approve(); let n = 0;
  while (r.phase === 'calling') { crash?.(r, n); r.step(); assert.ok(++n < 3000, 'never finished'); } return r;
}
const clean = r => { const a = r.audit(); assert.deepEqual([a.missed, a.again, a.oversold, a.overfull], [0, 0, 0, 0]); return a; };
test('the simulated wedding always has 400 guests', () => { for (let s = 1; s <= 50; s++) assert.equal(sum(N.makeWedding(s)), 400); });
test('cancelling a train strands exactly the households on it', () => { for (const c of N.trains) { const all = N.makeWedding(), r = new N.Replan(all, c); assert.ok(r.hit.length); for (const h of all) assert.equal(h.status !== 'ontrack', h.train === c); } });
test('example trips and routes are possible: they leave before they arrive, and trains arrive in time', () => { for (const c of N.trains) { const r = new N.Replan(N.makeWedding(), c); for (const o of r.options) { assert.ok(N.NOW < o.dep && o.dep < o.arr && o.arr <= N.DEADLINE); if (o.via) assert.ok(N.CITIES[o.via]); } } for (const h of N.makeWedding()) assert.ok(N.NOW < h.trip.dep && h.trip.dep < h.trip.arr && h.trip.arr <= N.DEADLINE); });
test('nobody is called before approval', () => { const r = new N.Replan(N.makeWedding(), 'Delhi'); r.step(); assert.equal(r.journal.length, 0); });
test('plans arrive in time and spare older guests long road trips', () => { for (let s = 1; s <= 50; s++) for (const c of N.trains) for (const h of run(s, c).hit) if (h.plan) { assert.ok(h.plan.arr <= N.DEADLINE); assert.ok(!(h.elder && h.plan.mode === 'road' && h.plan.arr - h.plan.dep > LONG_ROAD)); } });
test('1,000 runs with servers stopped at random lose nobody', () => {
  let recovered = 0;
  for (let s = 1; s <= 200; s++) for (const c of N.trains) { let x = s; const rand = () => (x = (x * 48271) % 2147483647) / 2147483647; recovered += clean(run(s, c, (r, n) => { if (n < 400) for (const w of [0, 1]) if (rand() < .04) r.stopWorker(w); })).recovered; }
  assert.ok(recovered > 100);
});
