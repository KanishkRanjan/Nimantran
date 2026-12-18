import { GeoRoutesClient, OptimizeWaypointsCommand } from '@aws-sdk/client-geo-routes';
import { packCars } from '../../../web/plan.js';
import { Problem } from '../../../src/wedding.js';

export const WINDOW = 60, VENUE = 'venue', AT_ONCE = 5, MAX_ARRIVALS = 800;

let geo; export const io = { get geo() { return geo ||= new GeoRoutesClient({}); }, set geo(v) { geo = v; } };

const bad = m => { throw new Problem(400, m); };
const point = p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite) && Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90 ? p : null;
const name = v => typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '';

function arrival(a) {
  if (!a || typeof a !== 'object') bad('Each arrival needs an id, a size, a time and a drop point.');
  const id = name(String(a.id ?? '')), drop = name(a.drop), to = name(a.to) || VENUE;
  if (!id) bad('Each arrival needs an id.');
  if (!Number.isInteger(a.size) || a.size < 1) bad('Each arrival needs at least one person.');
  if (!Number.isFinite(a.arr)) bad('Each arrival needs an arrival time.');
  if (!drop) bad('Each arrival needs the station or airport they reach.');
  return { id, size: a.size, arr: a.arr, drop, to };
}

async function pool(list, fn, size = AT_ONCE) {
  const out = new Array(list.length); let next = 0;
  await Promise.all(Array.from({ length: Math.min(size, list.length) }, async () => { while (next < list.length) { const i = next++; out[i] = await fn(list[i]); } }));
  return out;
}

export async function orderStops(from, stops, places = {}) {
  const origin = point(places[from]), at = stops.map(s => point(places[s]));
  if (!stops.length || !origin || at.some(p => !p)) return { stops, optimized: false };
  const ids = stops.map((s, i) => 'stop' + i), single = stops.length === 1;
  const ask = { Origin: origin, TravelMode: 'Car', OptimizeSequencingFor: 'FastestRoute', ...(single ? { Destination: at[0] } : { Waypoints: stops.map((s, i) => ({ Id: ids[i], Position: at[i] })) }) };
  try {
    const r = await io.geo.send(new OptimizeWaypointsCommand(ask));
    const order = single ? stops : (r.OptimizedWaypoints || []).map(w => stops[ids.indexOf(w.Id)]).filter(Boolean);
    if (order.length !== stops.length || new Set(order).size !== stops.length) return { stops, optimized: false };
    return { stops: order, optimized: true, metres: r.Distance, seconds: r.Duration };
  } catch (e) { return { stops, optimized: false, failed: e?.name || 'Error' }; }
}

export async function groupPickups(arrivals, { places = {}, window = WINDOW } = {}) {
  if (!Array.isArray(arrivals)) bad('Send a list of arrivals.');
  if (arrivals.length > MAX_ARRIVALS) bad(`Send at most ${MAX_ARRIVALS} arrivals at once.`);
  if (!Number.isFinite(window) || window < 0) bad('The pickup window must be zero or more minutes.');
  const clean = arrivals.map(arrival);
  if (new Set(clean.map(a => a.id)).size !== clean.length) bad('Each arrival needs its own id.');
  const goes = new Map(clean.map(a => [a.id, a.to]));
  return pool(packCars(clean, window), async car => ({ ...car, ...await orderStops(car.from, [...new Set(car.who.map(w => goes.get(w.id)))], places) }));
}

export function travelDesk(guests, cars = []) {
  if (!Array.isArray(guests)) bad('Send a list of guests.');
  const rides = new Map();
  for (const c of cars) for (const w of c.who) rides.set(w.id, [...rides.get(w.id) || [], c.no]);
  const cities = new Map();
  for (const g of guests) {
    const city = name(g.city) || null, key = city ? city.toLowerCase() : '';
    if (!cities.has(key)) cities.set(key, { city, households: 0, people: 0, guests: [] });
    const desk = cities.get(key), size = Number.isInteger(g.size) && g.size > 0 ? g.size : 1;
    desk.households += 1; desk.people += size;
    desk.guests.push({ id: g.id, size, mode: g.trip?.mode || null, arr: g.trip?.arr || null, drop: g.trip?.drop || null, cars: rides.get(String(g.id)) || [] });
  }
  const byTime = (a, b) => (a.arr || '\uffff').localeCompare(b.arr || '\uffff') || String(a.id).localeCompare(String(b.id));
  return [...cities.values()].map(d => ({ ...d, guests: d.guests.sort(byTime) }))
    .sort((a, b) => !a.city - !b.city || b.people - a.people || a.city.localeCompare(b.city));
}
