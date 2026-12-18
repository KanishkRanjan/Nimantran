export const name = 'train cancellations', label = 'railway cancellation and diversion notices';
export const applies = leg => leg.mode === 'train';
const LEVEL = { cancelled: 'high', diverted: 'medium', rescheduled: 'low' };

export function check(leg, { data }) {
  if (leg.mode !== 'train') return null;
  const table = data.notices;
  if (!table) return { hazard: name, level: 'missing', reason: 'No railway notices beyond the fog list were loaded.', source: { name: 'Railway notices', url: 'https://enquiry.indianrail.gov.in/mntes/', checked: null } };
  const day = leg.dep.slice(0, 10), number = String(leg.number || '').replace(/\D/g, '');
  const hit = table.items.find(n => n.number === number && (!n.dates || n.dates.includes(day)) && LEVEL[n.kind]);
  if (!hit) return null;
  return { hazard: name, level: LEVEL[hit.kind], reason: `Train ${number} is ${hit.kind} on ${day}${hit.detail ? ` (${hit.detail})` : ''}, per a railway notice. Check NTES or call 139.`, source: { name: hit.name || table.name, url: hit.url || table.url, checked: table.checked } };
}
