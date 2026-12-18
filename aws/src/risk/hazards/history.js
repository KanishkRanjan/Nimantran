import { legPlaces } from '../places.js';
import { at } from './alerts.js';

export const MEDIUM_SHARE = 0.02, YEARS = (from, to) => `${from.slice(0, 4)}–${to.slice(0, 4)}`;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export function historyFinding(hazard, field, words, leg, { data }, mediumShare = MEDIUM_SHARE) {
  const table = data.climate, month = new Date(at(leg.dep) + 19800000).getUTCMonth() + 1;
  if (!table) return { hazard: 'weather history', level: 'missing', reason: 'No weather history was loaded, so none was checked.', source: { name: 'Open-Meteo historical weather', url: 'https://open-meteo.com/en/docs/historical-weather-api', checked: null } };
  const source = { name: table.name, url: table.url, checked: table.checked };
  const rows = legPlaces(leg).map(p => ({ p, m: table.places[p.name]?.[month] })).filter(r => r.m?.[field] > 0);
  if (!rows.length) return null;
  const top = rows.sort((a, b) => b.m[field] / b.m.days - a.m[field] / a.m.days)[0], share = top.m[field] / top.m.days;
  return { hazard, level: share >= mediumShare ? 'medium' : 'low', reason: `${top.p.name}: ${top.m[field]} of ${top.m.days} ${MONTHS[month - 1]} days in ${YEARS(table.from, table.to)} had ${words(table.rules, top.p.terrain)}.`, source };
}
