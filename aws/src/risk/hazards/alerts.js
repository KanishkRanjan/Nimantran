import { legPlaces, km } from '../places.js';
import { EVENT_TZ, instant } from '../zones.js';

export const SEVERITY = { Extreme: 'high', Severe: 'high', Moderate: 'medium', Minor: 'low' };
export const DAY_MS = 86400000, IST = '+05:30';

export const at = (text, tz = EVENT_TZ) => /[zZ]|[+-]\d\d:\d\d$/.test(text) ? Date.parse(text) : instant(text.slice(0, 16), tz);

export function window(leg) {
  const dep = at(leg.dep), arr = leg.arr ? at(leg.arr) : dep;
  return { dep, arr: Number.isNaN(arr) || arr < dep ? dep : arr };
}

const RANK = { high: 3, medium: 2, low: 1, missing: 0 };
export const worst = findings => findings.filter(Boolean).sort((a, b) => RANK[b.level] - RANK[a.level])[0] || null;

const names = leg => legPlaces(leg).flatMap(p => p.names.map(n => n.toLowerCase()));

function touches(alert, leg) {
  const words = (alert.areas || []).map(a => a.toLowerCase()), mine = names(leg);
  if (words.some(w => mine.some(n => w === n || w.includes(n)))) return true;
  if (alert.lat === undefined || !alert.radiusKm) return false;
  return legPlaces(leg).some(p => !p.unknown && km(p, alert) <= alert.radiusKm);
}

function live(alert, leg, now) {
  const { dep, arr } = window(leg), onset = Date.parse(alert.onset), expires = alert.expires ? Date.parse(alert.expires) : onset + DAY_MS;
  return expires > now && onset <= arr && expires >= dep;
}

export function alertFinding(hazard, kinds, leg, { now, data }) {
  const hits = (data.alerts?.items || []).filter(a => kinds.includes(a.kind) && touches(a, leg) && live(a, leg, now));
  return worst(hits.map(a => ({ hazard, level: SEVERITY[a.severity] || 'medium', reason: `${a.source.name} alert: ${a.headline}`, source: { ...a.source, url: a.url || a.source.url } })));
}

export const noFeed = (hazard, { data }) => data.alerts ? null : { hazard: 'live alerts', level: 'missing', reason: 'No live weather alerts were loaded, so none were checked.', source: { name: 'SACHET (NDMA) and GDACS alert feeds', url: 'https://sachet.ndma.gov.in/', checked: null } };
