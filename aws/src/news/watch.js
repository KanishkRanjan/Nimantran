import { read } from '../store.js';
import { classify } from './classify.js';
import { affected, sameStory } from './match.js';
import { cached, remember, eventIds, eventTtl, record, announce } from './state.js';
import { latest } from './feeds.js';
import { REPLAYS } from './replay.js';

const DAY = 86400e3;
const addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);
const daysBetween = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / DAY);

export async function sort(a) {
  const known = await cached(a.url); if (known) return known;
  const story = await classify(a); await remember(a.url, story); return story;
}

async function eventOf(eventId) {
  try { return await read(eventId, b => ({ city: b.meta.city, guests: b.guests() })); } catch (e) { if (e.status === 404) return null; throw e; }
}

export async function watch(articles, ids, { replay, shift = 0 } = {}) {
  const stories = [];
  for (const a of articles) { const s = await sort(a); if (s.travel) stories.push({ ...s, from: addDays(s.from, shift), to: addDays(s.to, shift), headline: a.headline, url: a.url, outlet: a.outlet, of: a.published }); }
  const counts = { articles: articles.length, stories: stories.length, events: 0, matched: 0, told: 0 };
  for (const eventId of ids) {
    const event = await eventOf(eventId); if (!event) continue; counts.events++;
    for (const s of stories) {
      const item = await record(eventId, s, affected(s, event), { ttl: await eventTtl(eventId), sameStory, replay: replay ? { of: s.of } : null });
      if (!item) continue;
      counts.matched++; if (await announce(eventId, item)) counts.told++;
    }
  }
  return counts;
}

export function replayArticles(name, day) {
  const set = REPLAYS[name]; if (!set) throw Object.assign(new Error('No such replay'), { name: 'UnknownReplay' });
  const first = set.map(a => a.published).sort()[0];
  return { first, articles: set.filter(a => !day || daysBetween(first, a.published) === day - 1) };
}

export async function replayFor(eventId, { replay, day, to }) {
  const { first, articles } = replayArticles(replay, day);
  const event = await eventOf(eventId); if (!event) return { articles: 0, events: 0 };
  const deps = event.guests.filter(g => g.rsvp === 'yes' && g.trip).map(g => g.trip.dep.slice(0, 10)).sort();
  const target = to || deps[0] || first;
  return watch(articles, [eventId], { replay: true, shift: daysBetween(first, target) });
}

export const live = async () => watch(await latest(), await eventIds());
