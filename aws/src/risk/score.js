import { HAZARDS } from './hazards/index.js';
import { BUNDLED } from './data.js';

export const POINTS = { high: 70, medium: 40, low: 15, missing: 0 };
export const BANDS = [['high', 60], ['medium', 30], ['low', 0]];
const ORDER = { high: 0, medium: 1, low: 2, missing: 3 };

export const combine = levels => Math.round(100 * (1 - levels.reduce((left, l) => left * (1 - POINTS[l] / 100), 1)));
export const bandOf = n => BANDS.find(([, min]) => n >= min)[0];

const sourceKey = s => `${s.name}|${s.url}`;
const unique = (list, key) => [...new Map(list.map(x => [key(x), x])).values()];

export function score(leg, { now = Date.now(), data = BUNDLED, hazards = HAZARDS } = {}) {
  const ctx = { now, data }, ran = [], found = [];
  for (const h of hazards.filter(h => !h.applies || h.applies(leg))) {
    ran.push(h);
    found.push(...[h.check(leg, ctx)].flat().filter(Boolean));
  }
  const findings = unique(found, f => f.reason).sort((a, b) => ORDER[a.level] - ORDER[b.level]);
  const real = findings.filter(f => f.level !== 'missing'), n = combine(real.map(f => f.level));
  const checks = ran.map(h => h.label);
  const reasons = findings.map(f => f.reason);
  if (!real.length) reasons.unshift(`No hazard found. Checked: ${checks.join('; ')}.`);
  return { score: n, band: bandOf(n), reasons, sources: unique(findings.map(f => f.source), sourceKey), hazards: findings, checks };
}

export function rankByRisk(options, ctx) {
  return options.map(o => ({ ...o, risk: score(o, ctx) })).sort((a, b) => a.risk.score - b.risk.score || String(a.dep).localeCompare(String(b.dep)));
}
