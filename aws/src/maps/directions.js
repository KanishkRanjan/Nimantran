import { GeoRoutesClient, CalculateRoutesCommand, CalculateRouteMatrixCommand } from '@aws-sdk/client-geo-routes';
import { GeoPlacesClient, GeocodeCommand } from '@aws-sdk/client-geo-places';
import { Problem } from '../../../src/wedding.js';
import { read } from '../store.js';
import { listPlaces } from './places.js';

export const NEAR_METRES = 75, MAX_LANDMARKS = 4, FAR_METRES = 50_000, FROM_MAX = 120;
const EARTH_METRES = 6_371_000, LANGS = ['hi', 'en'], TRAVEL = { car: 'Car', walk: 'Pedestrian' };
const NO_GUEST = 'This link doesn’t work. Ask the family for a new one.';

let routes, places;
export const io = {
  read, list: listPlaces,
  get routes() { return routes ||= new GeoRoutesClient({}); }, set routes(v) { routes = v; },
  get places() { return places ||= new GeoPlacesClient({}); }, set places(v) { places = v; }
};

const SAY = {
  en: { past: n => `Go past ${n}.`, park: n => `Park in ${n}.`, walk: n => `Walk to ${n}.`, enter: n => `Enter at ${n}.` },
  hi: { past: n => `${n} से आगे निकलिए।`, park: n => `${n} में गाड़ी खड़ी कीजिए।`, walk: n => `${n} तक पैदल चलिए।`, enter: n => `${n} से अंदर आइए।` }
};

const say = (words, lang) => words?.[lang] || words?.en;
const radians = d => d * Math.PI / 180;
const flat = (p, at) => ({ x: radians(p.lng - at.lng) * Math.cos(radians(at.lat)) * EARTH_METRES, y: radians(p.lat - at.lat) * EARTH_METRES });
export const metres = (a, b) => Math.hypot(flat(b, a).x, flat(b, a).y);

export function along(line, point) {
  let best = { off: Infinity, at: 0 }, walked = 0;
  for (let i = 1; i < line.length; i++) {
    const a = flat(line[i - 1], point), b = flat(line[i], point), dx = b.x - a.x, dy = b.y - a.y, length = Math.hypot(dx, dy);
    const t = length ? Math.max(0, Math.min(1, -(a.x * dx + a.y * dy) / (length * length))) : 0, off = Math.hypot(a.x + t * dx, a.y + t * dy);
    if (off < best.off) best = { off, at: walked + t * length };
    walked += length;
  }
  return best;
}

export function landmarksOn(line, landmarks) {
  return landmarks.map(p => ({ p, ...along(line, p) })).filter(m => m.off <= NEAR_METRES).sort((a, b) => a.at - b.at).slice(0, MAX_LANDMARKS).map(m => m.p);
}

export function mapsLink(gate, lot, travel) {
  const q = new URLSearchParams({ api: '1', destination: `${gate.lat},${gate.lng}`, travelmode: travel === 'car' ? 'driving' : 'walking' });
  if (lot) q.set('waypoints', `${lot.lat},${lot.lng}`);
  return 'https://www.google.com/maps/dir/?' + q;
}

function choices(all, { stepFree, travel }) {
  const gates = all.filter(p => p.kind === 'gate' && (!stepFree || p.stepFree));
  if (!all.some(p => p.kind === 'gate')) throw new Problem(404, 'The hosts haven’t marked the gates yet. Ask them.');
  if (!gates.length) throw new Problem(404, 'No step-free gate is marked yet. Ask the hosts.');
  const lots = travel === 'car' ? all.filter(p => p.kind === 'lot' && gates.some(g => g.id === p.gate) && (!stepFree || p.stepFree)) : [];
  return { gates, ends: [...lots, ...gates.filter(g => !lots.some(l => l.gate === g.id))] };
}

async function locate(from, all, anchor, lang) {
  if (from === undefined || from === null || from === '') return null;
  if (typeof from === 'object') {
    const { lat, lng } = from;
    if (![lat, lng].every(Number.isFinite) || Math.abs(lat) > 90 || Math.abs(lng) > 180) throw new Problem(400, 'Give the place as a latitude and longitude.');
    return { lat, lng };
  }
  if (typeof from !== 'string' || from.length > FROM_MAX) throw new Problem(400, 'Say where you are in a few words.');
  const text = from.trim().toLowerCase(), named = all.find(p => Object.values(p.name).some(n => text.includes(n.toLowerCase())));
  if (named) return { lat: named.lat, lng: named.lng };
  const r = await io.places.send(new GeocodeCommand({ QueryText: from.trim(), BiasPosition: [anchor.lng, anchor.lat], MaxResults: 1, Language: lang }));
  const [lng, lat] = r.ResultItems?.[0]?.Position || [];
  if (!Number.isFinite(lat)) throw new Problem(404, 'We couldn’t find that place. Name a road or a landmark nearby.');
  if (metres({ lat, lng }, anchor) > FAR_METRES) throw new Problem(404, 'That place is far from the venue. Name a road or a landmark nearby.');
  return { lat, lng };
}

async function quickest(origin, ends, travel) {
  if (ends.length === 1) return ends[0];
  const r = await io.routes.send(new CalculateRouteMatrixCommand({ Origins: [{ Position: [origin.lng, origin.lat] }], Destinations: ends.map(p => ({ Position: [p.lng, p.lat] })), TravelMode: TRAVEL[travel], RoutingBoundary: { Unbounded: true } }));
  const times = r.RouteMatrix?.[0] || [], best = ends.map((p, i) => ({ p, s: times[i]?.Error ? Infinity : times[i]?.Duration ?? Infinity })).sort((a, b) => a.s - b.s)[0];
  if (best.s === Infinity) throw new Problem(502, 'We couldn’t find a road to the venue from there. Ask the hosts.');
  return best.p;
}

async function road(origin, end, travel) {
  const r = await io.routes.send(new CalculateRoutesCommand({ Origin: [origin.lng, origin.lat], Destination: [end.lng, end.lat], TravelMode: TRAVEL[travel], LegGeometryFormat: 'Simple' }));
  return (r.Routes?.[0]?.Legs || []).flatMap(l => l.Geometry?.LineString || []).map(([lng, lat]) => ({ lat, lng }));
}

function who(book, guestId) {
  if (!guestId) return null;
  const g = book.guests().find(g => g.id === guestId); if (!g) throw new Problem(404, NO_GUEST);
  return { lang: g.lang, stepFree: g.stepFree === true || (Array.isArray(g.needs) && g.needs.includes('stepFree')) };
}

function wants(opts, event, guest) {
  const lang = opts.lang ?? guest?.lang ?? event.lang ?? 'en', travel = opts.travel ?? 'car', stepFree = opts.stepFree ?? guest?.stepFree ?? false;
  if (!LANGS.includes(lang)) throw new Problem(400, 'Choose Hindi or English.');
  if (!TRAVEL[travel]) throw new Problem(400, 'Say car or walk.');
  if (typeof stepFree !== 'boolean') throw new Problem(400, 'Say yes or no for a step-free route.');
  return { lang, travel, stepFree };
}

const shown = (p, lang) => p && { id: p.id, name: say(p.name, lang), lat: p.lat, lng: p.lng };
const withNote = (line, p, lang) => p.note ? `${line} ${say(p.note, lang)}` : line;

export async function directions(eventId, from, opts = {}) {
  const { event, guest } = await io.read(eventId, b => ({ event: { lang: b.meta.lang }, guest: who(b, opts.guestId) }), { missing: NO_GUEST });
  const { lang, travel, stepFree } = wants(opts, event, guest), all = await io.list(eventId), { gates, ends } = choices(all, { stepFree, travel });
  const anchor = gates.find(g => g.main) || gates[0], origin = await locate(from, all, all.find(g => g.kind === 'gate' && g.main) || anchor, lang);
  const end = origin ? await quickest(origin, ends, travel) : ends.find(p => p.id === anchor.id || p.gate === anchor.id);
  const lot = end.kind === 'lot' ? end : null, gate = lot ? all.find(g => g.id === lot.gate) : end;
  const passed = origin ? landmarksOn(await road(origin, end, travel), all.filter(p => p.kind === 'landmark' && metres(p, origin) > NEAR_METRES)) : [];
  const words = SAY[lang], name = p => say(p.name, lang);
  const steps = [...passed.map(p => withNote(words.past(name(p)), p, lang)), ...(lot ? [withNote(words.park(name(lot)), lot, lang), words.walk(name(gate))] : []), withNote(words.enter(name(gate)), gate, lang)];
  return { gate: shown(gate, lang), lot: shown(lot, lang), link: mapsLink(gate, lot, travel), steps, lang, stepFree, travel };
}
