import test from 'node:test';
import assert from 'node:assert/strict';
import { store } from '../core/setup.js';
import { io } from '../../src/news/io.js';
import { listNews } from '../../src/news/state.js';
import { handler } from '../../src/news/handler.js';
import { RSS } from '../../src/news/feeds.js';
import { model, bus, web } from './fakes.js';

const NOW = Date.parse('2026-12-20T00:30:00Z'), at = (d, h) => `${d}T${h}`;
const rss = (title, link) => `<rss><channel><item><title>${title}</title><link>${link}</link><pubDate>Sun, 20 Dec 2026 06:00:00 +0530</pubDate></item></channel></rss>`;
const HEADLINE = 'Rail workers strike halts trains out of Lucknow';
const answers = { [HEADLINE]: { type: 'strike', places: ['Lucknow'], from: '2026-12-20', to: '2026-12-21', modes: ['train'], summary: 'A rail strike stops trains leaving Lucknow.', travel: true }, 'Film festival opens in Goa': { type: 'other', places: ['Goa'], travel: false } };

async function event(city, guests) {
  const { id } = await store.createBook({ title: 'Live Test', hosts: [{ name: 'Hosts', phone: '' }], venue: 'Hall', city, sessions: [{ type: 'main', start: at('2026-12-23', '18:00') }], lang: 'en' }, { now: () => NOW });
  await store.change(id, b => b.act('guests.add', { guests: guests.map((g, i) => ({ name: 'Fictional ' + i, size: 1, rsvp: 'yes', ...g })) }), { now: () => NOW });
  return { id, guests: await store.read(id, b => b.guests().map(g => g.id)) };
}

test('the scheduled run reads every feed, sorts new stories and flags guests in every event', async t => {
  const log = console.log, logs = []; console.log = (...a) => logs.push(a.join(' ')); t.after(() => { console.log = log; });
  const train = { city: 'Lucknow', trip: { mode: 'train', number: '12229', dep: at('2026-12-20', '22:00'), arr: at('2026-12-21', '10:00'), drop: 'Station' } };
  const one = await event('Udaipur', [train]), two = await event('Jaipur', [train, { ...train, city: 'Pune' }]), none = await event('Kochi', [{ ...train, city: 'Agra' }]);
  io.now = () => NOW; io.bedrock = model(answers); io.events = bus();
  io.fetch = web({ 'https://api.gdeltproject.org/': { articles: [] }, [RSS[0]]: rss(HEADLINE, 'https://www.example-news.in/strike'), [RSS[1]]: rss('Film festival opens in Goa', 'https://www.example-news.in/film'), [RSS[3]]: rss(HEADLINE, 'https://pib.gov.in/strike') }).fetch;
  const counts = await handler({});
  assert.deepEqual(counts, { articles: 2, stories: 2, events: 3, matched: 4, told: 4 });
  assert.equal(io.bedrock.seen.length, 2, 'the film story never reaches the model');
  const lucknow = async e => (await store.read(e.id, b => b.guests())).filter(g => g.city === 'Lucknow').map(g => g.id);
  for (const e of [one, two]) { const news = await listNews(e.id); assert.equal(news.length, 1); assert.deepEqual(news[0].guestIds, await lucknow(e)); assert.equal(news[0].status, 'confirmed'); assert.equal(news[0].replay, null); }
  assert.deepEqual(await listNews(none.id), []);
  assert.deepEqual(io.events.sent.map(e => `${e.detail.eventId}:${e.detail.story.status}`).sort(), [`${one.id}:confirmed`, `${one.id}:reported`, `${two.id}:confirmed`, `${two.id}:reported`].sort());
  assert.match(logs.at(-1), /^news\.run \{"replay":null,"articles":2/);
});
