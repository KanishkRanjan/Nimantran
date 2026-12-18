import test from 'node:test';
import assert from 'node:assert/strict';
import { score, rankByRisk, combine, bandOf } from '../../src/risk/score.js';
import { BUNDLED } from '../../src/risk/data.js';
import { DEMO_ROUTES, DEMO_NOW } from '../../src/risk/demo.js';
import { NOW, leg, alert, alerts } from './fakes.js';

const live = (...items) => ({ ...BUNDLED, alerts: alerts(...items), notices: { name: 'Railway notices', url: 'https://example.org/notices', checked: '2026-12-20', items: [] }, news: [] });
const hasSource = r => r.sources.length > 0 && r.sources.every(s => s.name && s.url && 'checked' in s);

test('a train on the fog list scores high, and says it is the fog list', () => {
  const r = score(leg({ mode: 'train', number: '12584', dep: '2026-12-26T06:00', arr: '2026-12-26T12:40', from: 'Delhi', to: 'Lucknow' }), { now: NOW, data: live() });
  assert.equal(r.band, 'high');
  assert.match(r.reasons[0], /Train 12584 is on the railways’ fog cancellation list/);
  assert.equal(r.hazards[0].hazard, 'fog');
  assert.ok(hasSource(r));
});

test('a leg under a severe heavy-rainfall alert scores high with the alert as its reason', () => {
  const r = score(leg({ mode: 'flight', airline: 'QP', number: 'ZZ101', dep: '2026-12-21T07:00', arr: '2026-12-21T09:00', from: 'Chennai', to: 'Bengaluru' }), { now: NOW, data: live(alert()) });
  assert.equal(r.band, 'high');
  assert.equal(r.hazards[0].hazard, 'heavy rain');
  assert.match(r.reasons[0], /^SACHET \(NDMA CAP alerts\) alert: Heavy rainfall/);
  assert.equal(r.hazards[0].source.url, alert().url);
});

test('a leg under a cyclone alert scores high with the cyclone as its reason', () => {
  const cyclone = alert({ id: 'G1', kind: 'cyclone', severity: 'Severe', headline: 'Tropical Cyclone ZZ-26 (GDACS Orange alert)', areas: [], lat: 19.5, lon: 84.5, radiusKm: 500, source: { name: 'GDACS cyclone alerts', url: 'https://www.gdacs.org/', checked: '2026-12-20' } });
  const r = score(leg({ mode: 'train', number: 'ZZ301', dep: '2026-12-21T06:00', arr: '2026-12-21T14:00', from: 'Kolkata', to: 'Bhubaneswar' }), { now: NOW, data: live(cyclone) });
  assert.equal(r.band, 'high');
  assert.equal(r.hazards[0].hazard, 'cyclone');
  assert.match(r.reasons[0], /Tropical Cyclone ZZ-26/);
});

test('a leg with no hazards scores low and lists every check that ran', () => {
  const r = score(leg({ mode: 'train', number: 'ZZ401' }), { now: NOW, data: live() });
  assert.equal(r.score, 0); assert.equal(r.band, 'low');
  assert.match(r.reasons[0], /^No hazard found\. Checked: railway fog cancellation list/);
  for (const check of ['heavy rain', 'cyclone', 'snow', 'cold wave', 'railway cancellation']) assert.ok(r.reasons[0].includes(check), check);
  assert.ok(!r.reasons[0].includes('airline'));
  assert.deepEqual(r.hazards, []);
});

test('every reason has a source, demo routes included', () => {
  for (const o of rankByRisk(DEMO_ROUTES, { now: DEMO_NOW, data: live(alert({ areas: ['Lucknow'], kind: 'fog', severity: 'Moderate', headline: 'Dense fog over Lucknow', onset: '2026-12-25T20:00:00+05:30', expires: '2026-12-26T10:00:00+05:30' })) })) {
    assert.equal(o.risk.hazards.length + (o.risk.hazards.some(h => h.level !== 'missing') ? 0 : 1), o.risk.reasons.length);
    for (const h of o.risk.hazards) assert.ok(h.source?.name && 'url' in h.source && 'checked' in h.source, h.reason);
  }
});

test('demo routes come back ranked, safest first', () => {
  const ranked = rankByRisk(DEMO_ROUTES, { now: DEMO_NOW });
  assert.deepEqual(ranked.map(o => o.id), ['r4', 'r2', 'r3', 'r1']);
  for (let i = 1; i < ranked.length; i++) assert.ok(ranked[i - 1].risk.score <= ranked[i].risk.score);
  assert.equal(ranked.at(-1).risk.band, 'high');
});

test('missing inputs are said in the reasons, never filled in', () => {
  const r = score(leg({ mode: 'flight', airline: 'ZZ', number: 'ZZ101' }), { now: NOW, data: { ...BUNDLED, airlines: null } });
  assert.ok(r.reasons.includes('No live weather alerts were loaded, so none were checked.'));
  assert.ok(r.reasons.includes('No airline cancellation figures were loaded.'));
  assert.ok(r.reasons.includes('No News watch matches were loaded.'));
  assert.equal(r.score, 0);
});

test('hazards combine as independent chances, each level worth a fixed share', () => {
  assert.equal(combine([]), 0); assert.equal(combine(['high']), 70); assert.equal(combine(['medium']), 40);
  assert.equal(combine(['medium', 'medium']), 64); assert.equal(combine(['high', 'high']), 91); assert.equal(combine(['low', 'missing']), 15);
  assert.deepEqual([0, 29, 30, 59, 60, 100].map(bandOf), ['low', 'low', 'medium', 'medium', 'high', 'high']);
});

test('a new hazard is only data: score takes any module with the same shape', () => {
  const strike = { name: 'strike', label: 'test strike list', check: () => ({ hazard: 'strike', level: 'medium', reason: 'A bandh is reported.', source: { name: 'Test', url: 'https://example.org', checked: '2026-12-20' } }) };
  const r = score(leg(), { now: NOW, data: live(), hazards: [strike] });
  assert.equal(r.score, 40); assert.deepEqual(r.reasons, ['A bandh is reported.']); assert.deepEqual(r.checks, ['test strike list']);
});
