import { test } from 'node:test'; import assert from 'node:assert/strict'; import * as N from '../web/engine.js';
const sum = a => a.reduce((n, h) => n + h.size, 0);
function run(seed, flight, crash) {
  const r = new N.Replan(N.makeWedding(seed), flight, seed); r.approve(); let n = 0;
  while (r.phase === 'calling') { crash?.(r, n); r.step(); assert.ok(++n < 3000, 'never finished'); } return r;
}
const clean = r => { const a = r.audit(); assert.deepEqual([a.missed, a.again, a.oversold, a.overfull], [0, 0, 0, 0]); return a; };
test('the simulated wedding always has 400 guests', () => { for (let s = 1; s <= 50; s++) assert.equal(sum(N.makeWedding(s)), 400); });
test('nobody is called before approval', () => { const r = new N.Replan(N.makeWedding(), '214'); r.step(); assert.equal(r.journal.length, 0); });
test('plans arrive in time and spare older guests long road trips', () => { for (let s = 1; s <= 50; s++) for (const f of N.flights) for (const h of run(s, f.no).hit) if (h.plan) { assert.ok(h.plan.arr <= N.DEADLINE); assert.ok(!(h.elder && h.plan.mode === 'road')); } });
test('1,000 runs with servers stopped at random lose nobody', () => {
  let recovered = 0;
  for (let s = 1; s <= 200; s++) for (const f of N.flights) { let x = s; const rand = () => (x = (x * 48271) % 2147483647) / 2147483647; recovered += clean(run(s, f.no, (r, n) => { if (n < 400) for (const w of [0, 1]) if (rand() < .04) r.stopWorker(w); })).recovered; }
  assert.ok(recovered > 100);
});
