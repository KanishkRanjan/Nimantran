import { headline } from '../../web/live.js';

export const KEEP_NEWS = 20, KEEP_ALERTS = 30;
const POSITION_KINDS = { 'guest.location': 'guest', 'driver.location': 'driver' };

const people = list => list.reduce((n, g) => n + (g.size || 0), 0);
export const eventOf = view => view.event ?? view.wedding ?? {};

export function headcount(guests = []) {
  const coming = guests.filter(g => g.rsvp === 'yes');
  return {
    coming: people(coming),
    reached: people(coming.filter(g => g.arrived)),
    onTheWay: people(coming.filter(g => !g.arrived && g.trip)),
    needHelp: people(coming.filter(g => !g.arrived && g.plan?.state === 'help')),
  };
}

export const needsCall = (guests = []) => guests.filter(g => g.rsvp === 'yes' && !g.arrived && g.plan?.state === 'help');

export const emptyFeed = Object.freeze({ news: [], alerts: [], positions: {} });

const onEarth = (lat, lng) => Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;

function withNews(news, story) {
  if (!story?.headline || !/^https:\/\//.test(story.url ?? '')) return news;
  const confirmed = story.status === 'confirmed' || news.some(n => n.url === story.url && n.status === 'confirmed');
  const entry = { headline: story.headline, url: story.url, outlet: story.outlet ?? '', status: confirmed ? 'confirmed' : 'reported' };
  return [entry, ...news.filter(n => n.url !== story.url)].slice(0, KEEP_NEWS);
}

function withPosition(positions, kind, d, at) {
  const id = kind === 'guest' ? d.guestId : d.driverId;
  if (!id || !onEarth(d.lat, d.lng)) return positions;
  return { ...positions, [`${kind}:${id}`]: { kind, id, lat: d.lat, lng: d.lng, at, simulated: d.simulated === true } };
}

export function feed(state, message, guests = []) {
  if (message.type !== 'event') return state;
  const d = message.detail ?? {};
  if (message.kind === 'news.match') return { ...state, news: withNews(state.news, d.story) };
  if (POSITION_KINDS[message.kind]) return { ...state, positions: withPosition(state.positions, POSITION_KINDS[message.kind], d, message.at) };
  const text = headline(message, guests);
  if (!text) return state;
  const positions = message.kind === 'guest.arrived' ? Object.fromEntries(Object.entries(state.positions).filter(([k]) => k !== `guest:${d.guestId}`)) : state.positions;
  const alert = { id: `${message.kind}:${message.at}:${state.alerts.length}`, kind: message.kind, text, at: message.at, simulated: d.simulated === true };
  return { ...state, positions, alerts: [alert, ...state.alerts].slice(0, KEEP_ALERTS) };
}

export function pins(places = [], positions = {}, guests = []) {
  const name = id => guests.find(g => g.id === id)?.name;
  const fromPlaces = places.filter(p => onEarth(p.lat, p.lng)).map(p => ({ key: `place:${p.id}`, kind: p.kind, label: p.name?.en ?? p.id, lat: p.lat, lng: p.lng, simulated: false }));
  const moving = Object.values(positions).map(p => ({ key: `${p.kind}:${p.id}`, kind: p.kind, label: p.kind === 'guest' ? name(p.id) ?? 'Guest' : `Driver ${p.id}`, lat: p.lat, lng: p.lng, simulated: p.simulated }));
  return [...fromPlaces, ...moving];
}

export function centre(places = []) {
  const main = places.find(p => p.kind === 'gate' && p.main) ?? places.find(p => onEarth(p.lat, p.lng));
  return main ? { lng: main.lng, lat: main.lat, zoom: 15 } : { lng: 78.9, lat: 22.5, zoom: 4 };
}

export function readPass(hash, storage) {
  const [eventId, key] = hash.replace(/^#/, '').split('.');
  if (!/^[a-z2-9]{12}$/.test(eventId ?? '')) return null;
  const stored = () => { try { return storage?.getItem('nimantran:' + eventId) ?? ''; } catch { return ''; } };
  const hostKey = /^[a-z2-9]{32}$/.test(key ?? '') ? key : stored();
  return /^[a-z2-9]{32}$/.test(hostKey) ? { eventId, hostKey } : { eventId, hostKey: '' };
}
