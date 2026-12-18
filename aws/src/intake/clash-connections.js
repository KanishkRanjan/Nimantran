export const SOURCE = 'demo routes data';

const DEMO = [
  ['udaipur', 'jaipur', [['train', 'Demo Mewar Express', 'ZZ201', '06:10', 390], ['train', 'Demo Aravali Link', 'ZZ203', '13:25', 420], ['flight', 'Demo Air', 'ZZ501', '09:00', 60], ['flight', 'Demo Air', 'ZZ503', '15:30', 60]]],
  ['udaipur', 'lucknow', [['train', 'Demo Awadh Mail', 'ZZ211', '07:40', 1140], ['flight', 'Demo Air', 'ZZ511', '11:15', 120], ['flight', 'Demo Air', 'ZZ513', '16:45', 120]]],
  ['jaipur', 'lucknow', [['train', 'Demo Pink City Express', 'ZZ221', '05:55', 780], ['flight', 'Demo Air', 'ZZ521', '10:20', 95], ['flight', 'Demo Air', 'ZZ523', '17:05', 95]]]
];

const TABLE = new Map(DEMO.flatMap(([a, b, trips]) => [[`${a}|${b}`, trips], [`${b}|${a}`, trips]]));

const pad = n => String(n).padStart(2, '0');
const stamp = ms => { const d = new Date(ms); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`; };

export function cityOf(entry) {
  const label = entry.place?.label || entry.venue || '';
  const parts = label.split(',').map(p => p.replace(/\d+/g, '').trim()).filter(Boolean);
  const known = new Set(DEMO.flatMap(([a, b]) => [a, b]));
  const hit = parts.find(p => known.has(p.toLowerCase()));
  return (hit || parts.at(-1) || '').toLowerCase();
}

export function connectionsBetween(fromCity, toCity, { after, before, limit = 3 }) {
  const trips = TABLE.get(`${fromCity}|${toCity}`) ?? [];
  const day = Math.floor(before / 86400000) * 86400000;
  return trips
    .map(([mode, name, number, at, minutes]) => {
      const [h, m] = at.split(':').map(Number), departs = day + (h * 60 + m) * 60000;
      return { mode, name, number, from: fromCity, to: toCity, departs: stamp(departs), arrives: stamp(departs + minutes * 60000), source: SOURCE, at: departs, until: departs + minutes * 60000 };
    })
    .filter(c => c.at >= after && c.until <= before)
    .sort((a, b) => b.until - a.until)
    .slice(0, limit)
    .map(({ at, until, ...c }) => c);
}
