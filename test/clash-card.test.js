import { test } from 'node:test'; import assert from 'node:assert/strict';
import { clashCard, DEMO_CALENDAR } from '../web/clash-card.js';

const brief = (title, start, venue) => ({ eventId: null, title, start, end: null, venue });
const same = { first: brief('Sangeet', '2026-12-27T18:00', 'Neelkamal'), second: brief('Reception', '2026-12-27T19:00', 'Lakeview'), overlapMinutes: 180, city: 'udaipur', leaveBy: '2026-12-27T18:15', travelMinutes: 45 };
const apart = { first: brief('Mehendi', '2026-12-28T11:00', 'Jaipur Hall'), second: brief('Reception', '2026-12-28T15:00', 'Lakeview'), overlapMinutes: 60, city: null, cities: ['jaipur', 'udaipur'], connectionsSource: 'demo routes data', connections: [{ mode: 'flight', name: 'Demo Air', number: 'ZZ503', departs: '2026-12-28T15:30', arrives: '2026-12-28T16:30' }] };

test('a same-city clash shows both titles, the overlap, and a leave-by time', () => {
  const html = clashCard([same]);
  for (const s of ['Sangeet', 'Reception', '180 minutes', 'Leave by 18:15', '45 minutes of travel']) assert.ok(html.includes(s), s);
});

test('a cross-city clash lists connections with their source', () => {
  const html = clashCard([apart]);
  for (const s of ['demo routes data', 'flight Demo Air ZZ503', 'departs 15:30', 'arrives 16:30']) assert.ok(html.includes(s), s);
  assert.ok(!html.includes('Leave by'));
});

test('a failed route shows its reason and an empty list says no clashes', () => {
  assert.ok(clashCard([{ ...same, leaveBy: null, travelMinutes: null, reason: 'Travel times are not available right now.' }]).includes('not available'));
  assert.ok(clashCard([]).includes('No clashes'));
  assert.ok(clashCard(undefined).includes('No clashes'));
});

test('titles are escaped', () => {
  const html = clashCard([{ ...same, first: brief('<img src=x>', '2026-12-27T18:00', 'A&B') }]);
  assert.ok(!html.includes('<img')); assert.ok(html.includes('&lt;img') && html.includes('A&amp;B'));
});

test('the demo calendar is a 27 Dec clash in Udaipur', () => {
  const [a, b] = DEMO_CALENDAR;
  assert.ok(a.start.startsWith('2026-12-27') && b.start.startsWith('2026-12-27') && b.start < a.end);
  assert.ok(DEMO_CALENDAR.every(e => e.title && e.start && Number.isFinite(e.place.lat) && Number.isFinite(e.place.lon)));
});
