const ALIASES = { 'new delhi': 'delhi', 'ncr': 'delhi', 'delhi ncr': 'delhi', 'igi': 'delhi', bombay: 'mumbai', bangalore: 'bengaluru', gurgaon: 'gurugram', calcutta: 'kolkata', madras: 'chennai', poona: 'pune', banaras: 'varanasi', allahabad: 'prayagraj', trivandrum: 'thiruvananthapuram', cochin: 'kochi' };
const REGIONS = {
  'north india': ['delhi', 'gurugram', 'noida', 'chandigarh', 'amritsar', 'jaipur', 'lucknow', 'kanpur', 'varanasi', 'prayagraj', 'agra', 'patna', 'dehradun'],
  'punjab': ['amritsar', 'chandigarh', 'ludhiana', 'jalandhar'], 'uttar pradesh': ['lucknow', 'kanpur', 'varanasi', 'prayagraj', 'agra', 'noida'],
  'rajasthan': ['jaipur', 'udaipur', 'jodhpur'], 'bihar': ['patna', 'gaya'], 'tamil nadu': ['chennai', 'coimbatore', 'madurai'], 'kerala': ['kochi', 'thiruvananthapuram', 'kozhikode']
};
const NOISE = /\b(international|domestic|airport|railway|station|junction|city|district|region)\b/g;
export const place = s => { const p = String(s).toLowerCase().replace(NOISE, ' ').replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim(); return ALIASES[p] || p; };
export const places = list => new Set(list.map(place).flatMap(p => REGIONS[p] ? [p, ...REGIONS[p]] : [p]).filter(Boolean));
const MODE_OF = { flight: 'flight', train: 'train', bus: 'road', road: 'road' };

const overlaps = (s, t) => s.from <= t.arr.slice(0, 10) && s.to >= t.dep.slice(0, 10);
const onRoute = (s, where, g) => {
  const t = g.trip;
  if (s.airlines.length && t.mode === 'flight') return s.airlines.some(c => t.number.startsWith(c));
  if (s.trains.length && t.mode === 'train') return s.trains.includes(t.number);
  if (s.modes.length && !s.modes.includes(MODE_OF[t.mode])) return false;
  return [g.city, ...where].some(c => c && s.at.has(place(c)));
};

export function affected(story, event) {
  if (!story.travel) return [];
  const s = { ...story, at: places(story.places) };
  return event.guests.filter(g => g.rsvp === 'yes' && !g.arrived && g.trip && overlaps(s, g.trip) && onRoute(s, [event.city], g)).map(g => g.id).sort();
}

export const sameStory = (a, b) => a.type === b.type && a.from <= b.to && b.from <= a.to && ([...places(a.places)].some(p => places(b.places).has(p)) || a.airlines.some(c => b.airlines.includes(c)));
