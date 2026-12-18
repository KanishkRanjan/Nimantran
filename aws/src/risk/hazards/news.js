import { legPlaces } from '../places.js';
import { window, DAY_MS } from './alerts.js';

export const name = 'road and news', label = 'News watch matches: road closures, strikes, landslides';
const LEVEL = { confirmed: 'high', reported: 'medium' };

export function check(leg, { data }) {
  if (!data.news) return { hazard: name, level: 'missing', reason: 'No News watch matches were loaded.', source: { name: 'News watch (R06)', url: 'https://github.com/KanishkRanjan/Nimantran/blob/main/aws/src/news/README.md', checked: null } };
  const mine = legPlaces(leg).flatMap(p => p.names.map(n => n.toLowerCase())), { dep, arr } = window(leg);
  const near = s => (s.places || []).some(p => mine.includes(String(p).toLowerCase()));
  const timely = s => !s.at || (Date.parse(s.at) <= arr && Date.parse(s.at) + DAY_MS * (s.days || 1) >= dep);
  const hits = data.news.filter(s => LEVEL[s.status] && near(s) && timely(s)).sort((a, b) => (b.status === 'confirmed') - (a.status === 'confirmed'));
  if (!hits.length) return null;
  const s = hits[0];
  return { hazard: name, level: LEVEL[s.status], reason: `${s.status === 'confirmed' ? 'Confirmed' : 'Reported'}: ${s.headline} (${s.outlet}).`, source: { name: s.outlet, url: s.url, checked: s.checked || null } };
}
