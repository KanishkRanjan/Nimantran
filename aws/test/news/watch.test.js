import test from 'node:test';
import assert from 'node:assert/strict';
import { store } from '../core/setup.js';
import { io } from '../../src/news/io.js';
import { listNews } from '../../src/news/state.js';
import { handler } from '../../src/news/handler.js';
import { model, bus, DEC_2025_ANSWERS } from './fakes.js';

const FIRST = '2026-12-24';
const at = (day, h) => `${day}T${h}`;
const flight = (number, day, from = 'New Delhi') => ({ city: from, rsvp: 'yes', size: 2, trip: { mode: 'flight', number, dep: at(day, '07:00'), arr: at(day, '09:00'), drop: 'Airport' } });
const quiet = t => { const log = console.log, logs = []; console.log = (...a) => logs.push(a.join(' ')); t.after(() => { console.log = log; }); return logs; };

async function event(guests) {
  const { id } = await store.createBook({ title: 'Test Event', hosts: [{ name: 'Test hosts', phone: '' }], venue: 'Hall', city: 'Udaipur', sessions: [{ type: 'main', start: at('2026-12-27', '18:00') }], lang: 'en' }, { now: () => Date.parse('2026-12-18T00:00:00Z') });
  await store.change(id, b => b.act('guests.add', { guests: guests.map((g, i) => ({ name: 'Fictional ' + i, phone: '98765432' + String(10 + i), ...g })) }), { now: () => Date.parse('2026-12-18T00:00:00Z') });
  const ids = await store.read(id, b => Object.fromEntries(b.guests().map(g => [g.name, g.id])));
  return { id, ids: guests.map((_, i) => ids['Fictional ' + i]) };
}
function fresh() { io.bedrock = model(DEC_2025_ANSWERS); io.events = bus(); io.now = () => Date.parse('2026-12-18T06:00:00Z'); return { m: io.bedrock, b: io.events }; }

test('a replay of real Dec 2025 coverage flags the affected guests on the first day', async t => {
  quiet(t); const { b } = fresh();
  const { id, ids: [indigo, otherAirline, pune, late] } = await event([flight('6E2041', FIRST), flight('AI101', FIRST), flight('6E555', FIRST, 'Pune'), flight('6E777', '2026-12-27')]);
  const counts = await handler({ replay: 'dec-2025', eventId: id, day: 1 });
  assert.equal(counts.articles, 1);
  const [story] = await listNews(id);
  assert.deepEqual(story.guestIds, [indigo, pune].sort()); assert.ok(!story.guestIds.includes(otherAirline) && !story.guestIds.includes(late));
  assert.equal(story.status, 'reported'); assert.deepEqual(story.replay, { of: '2025-12-04' });
  assert.equal(story.headline, 'Chaos after India\'s biggest airline IndiGo cancels 1,200 flights'); assert.equal(story.from, FIRST);
  assert.equal(b.sent.length, 1);
  assert.deepEqual(b.sent[0].detail, { eventId: id, guestIds: [indigo, pune].sort(), story: { id: story.id, headline: story.headline, url: story.url, outlet: 'gulftoday.ae', summary: story.summary, status: 'reported', replay: { of: '2025-12-04' } } });
  assert.equal(b.sent[0].Source, 'nimantran.news'); assert.equal(b.sent[0].DetailType, 'news.match');
});

test('a second outlet and an official source turn the story confirmed, once', async t => {
  quiet(t); const { b } = fresh();
  const { id } = await event([flight('6E2041', FIRST)]);
  await handler({ replay: 'dec-2025', eventId: id, day: 1 });
  await handler({ replay: 'dec-2025', eventId: id, day: 2 });
  const news = await listNews(id);
  assert.equal(news.length, 1); assert.equal(news[0].status, 'confirmed');
  assert.deepEqual(news[0].outlets, ['businesstoday.in', 'gulftoday.ae', 'newsonair.gov.in']);
  assert.deepEqual(b.sent.map(e => e.detail.story.status), ['reported', 'confirmed']);
});

test('one more article from the same outlet does not confirm a story', async t => {
  quiet(t); fresh();
  const { id } = await event([flight('6E2041', '2026-12-25')]);
  await handler({ replay: 'dec-2025', eventId: id, day: 2, to: '2026-12-24' });
  assert.deepEqual((await listNews(id)).map(s => s.status), ['confirmed']);
  io.bedrock = model(DEC_2025_ANSWERS); io.events = bus();
  const { id: id2 } = await event([flight('6E2041', '2026-12-25')]);
  const { REPLAYS } = await import('../../src/news/replay.js'), keep = REPLAYS['dec-2025'];
  REPLAYS['dec-2025'] = keep.filter(a => a.outlet !== 'newsonair.gov.in' && a.outlet !== 'gulftoday.ae'); t.after(() => { REPLAYS['dec-2025'] = keep; });
  await handler({ replay: 'dec-2025', eventId: id2, day: 1, to: '2026-12-25' });
  const [s] = await listNews(id2); assert.equal(s.status, 'reported'); assert.deepEqual(s.outlets, ['businesstoday.in']);
});

test('running the same replay twice changes nothing and tells nobody twice', async t => {
  quiet(t); const { m, b } = fresh();
  const { id } = await event([flight('6E2041', FIRST)]);
  await handler({ replay: 'dec-2025', eventId: id, day: 1 });
  const before = await listNews(id), asked = m.seen.length;
  await handler({ replay: 'dec-2025', eventId: id, day: 1 });
  assert.deepEqual(await listNews(id), before); assert.equal(b.sent.length, 1); assert.equal(m.seen.length, asked);
});

test('a failed send is retried on the next run', async t => {
  quiet(t); const { b } = fresh(); b.fail = true;
  const { id } = await event([flight('6E2041', FIRST)]);
  await assert.rejects(handler({ replay: 'dec-2025', eventId: id, day: 1 }), { name: 'PutEventsFailed' });
  b.fail = false; await handler({ replay: 'dec-2025', eventId: id, day: 1 });
  assert.equal(b.sent.length, 1);
});

test('a guest added later is told about a story already known', async t => {
  quiet(t); const { b } = fresh();
  const { id } = await event([flight('6E2041', FIRST)]);
  await handler({ replay: 'dec-2025', eventId: id, day: 1 });
  await store.change(id, bk => bk.act('guests.add', { guests: [{ name: 'Fictional late', phone: '9876543299', ...flight('6E9', FIRST, 'Mumbai') }] }), { now: () => Date.parse('2026-12-18T00:00:00Z') });
  await handler({ replay: 'dec-2025', eventId: id, day: 1 });
  assert.equal(b.sent.length, 2); assert.equal(b.sent[1].detail.guestIds.length, 2); assert.equal((await listNews(id))[0].guestIds.length, 2);
});

test('fog coverage flags Delhi travellers on the fog days, and news leaves no names behind', async t => {
  const logs = quiet(t); const { b } = fresh();
  const { id, ids: [delhi, chennai] } = await event([flight('ZZ101', '2026-12-26'), flight('ZZ102', '2026-12-26', 'Chennai')]);
  await handler({ replay: 'dec-2025', to: '2026-12-01', eventId: id });
  const news = await listNews(id), fog = news.filter(s => s.type === 'weather');
  assert.deepEqual(fog.map(s => s.guestIds), [[delhi]]); assert.equal(fog[0].status, 'confirmed'); assert.ok(news.every(s => !s.guestIds.includes(chennai)));
  const text = JSON.stringify([b.sent, logs, news]); assert.ok(!/Fictional|98765/.test(text));
});

test('a replay needs an event id and well-formed day and date', async () => {
  for (const bad of [{ replay: 'dec-2025' }, { replay: 'dec-2025', eventId: 'x', day: 0 }, { replay: 'dec-2025', eventId: 'x', to: '24-12-2026' }]) await assert.rejects(handler(bad), { name: 'BadReplay' });
  await assert.rejects(handler({ replay: 'nope', eventId: 'x' }), { name: 'UnknownReplay' });
});

test('a replay for an event that is gone does nothing', async t => { quiet(t); fresh(); assert.deepEqual(await handler({ replay: 'dec-2025', eventId: 'nosuchevent' }), { articles: 0, events: 0 }); });
