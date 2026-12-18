import { describe, test, expect } from 'vitest';
import { headcount, needsCall, feed, emptyFeed, pins, centre, readPass, eventOf, KEEP_ALERTS } from '../src/room.js';

const guests = [
  { id: 'g1', name: 'Nani ji', size: 2, rsvp: 'yes', trip: { mode: 'train' }, arrived: true },
  { id: 'g2', name: 'Gupta family', size: 4, rsvp: 'yes', trip: { mode: 'train' }, plan: { state: 'help' } },
  { id: 'g3', name: 'Rohan', size: 1, rsvp: 'yes', trip: { mode: 'flight' }, plan: { state: 'confirmed' } },
  { id: 'g4', name: 'Leela', size: 3, rsvp: 'yes' },
  { id: 'g5', name: 'Bose family', size: 5, rsvp: 'no' },
];
const event = (kind, detail, at = '2026-12-18T10:00:00Z') => ({ type: 'event', kind, detail, at });
const story = (url, status = 'reported', headline = 'Fog delays trains') => ({ story: { headline, url, outlet: 'Example News', status } });

describe('headcount', () => {
  test('counts people, not households, among those coming', () => {
    expect(headcount(guests)).toEqual({ coming: 10, reached: 2, onTheWay: 5, needHelp: 4 });
    expect(headcount()).toEqual({ coming: 0, reached: 0, onTheWay: 0, needHelp: 0 });
  });
  test('the call list is everyone coming who asked for help and has not arrived', () => {
    expect(needsCall(guests).map(g => g.id)).toEqual(['g2']);
  });
  test('the event works under its old and new name', () => {
    expect(eventOf({ wedding: { one: 'A' } })).toEqual({ one: 'A' });
    expect(eventOf({ event: { one: 'B' }, wedding: { one: 'A' } })).toEqual({ one: 'B' });
  });
});

describe('the live feed', () => {
  test('news stays reported until a confirmation, and never goes back', () => {
    let s = feed(emptyFeed, event('news.match', story('https://a.test/1')));
    expect(s.news).toEqual([{ headline: 'Fog delays trains', url: 'https://a.test/1', outlet: 'Example News', status: 'reported' }]);
    s = feed(s, event('news.match', story('https://a.test/1', 'confirmed')));
    s = feed(s, event('news.match', story('https://a.test/1', 'reported', 'Fog delays trains, update')));
    expect(s.news).toHaveLength(1);
    expect(s.news[0]).toMatchObject({ status: 'confirmed', headline: 'Fog delays trains, update' });
  });
  test('a story without a safe link or a headline is dropped', () => {
    expect(feed(emptyFeed, event('news.match', story('javascript:alert(1)'))).news).toEqual([]);
    expect(feed(emptyFeed, event('news.match', { story: { url: 'https://a.test/2' } })).news).toEqual([]);
  });
  test('positions keep the latest place of each guest and driver, and drop impossible ones', () => {
    let s = feed(emptyFeed, event('guest.location', { guestId: 'g2', lat: 24.6, lng: 73.7, simulated: true }));
    s = feed(s, event('guest.location', { guestId: 'g2', lat: 24.61, lng: 73.71 }));
    s = feed(s, event('driver.location', { driverId: 'car-3', lat: 24.5, lng: 73.6 }));
    s = feed(s, event('driver.location', { driverId: 'car-4', lat: 124.5, lng: 73.6 }));
    s = feed(s, event('guest.location', { guestId: 'g3', lat: '24', lng: 73 }));
    expect(s.positions).toEqual({
      'guest:g2': { kind: 'guest', id: 'g2', lat: 24.61, lng: 73.71, at: '2026-12-18T10:00:00Z', simulated: false },
      'driver:car-3': { kind: 'driver', id: 'car-3', lat: 24.5, lng: 73.6, at: '2026-12-18T10:00:00Z', simulated: false },
    });
  });
  test('an arrival becomes an alert and takes the guest off the map', () => {
    let s = feed(emptyFeed, event('guest.location', { guestId: 'g1', lat: 24.6, lng: 73.7 }));
    s = feed(s, event('guest.arrived', { guestId: 'g1', gate: 'Gate 2' }), guests);
    expect(s.positions).toEqual({});
    expect(s.alerts.map(a => a.text)).toEqual(['Nani ji just reached Gate 2']);
  });
  test('simulated alerts are marked, unknown kinds and nudges change nothing, and the list is capped', () => {
    const s = feed(emptyFeed, event('radar.planb', { guestIds: ['g2'], simulated: true }));
    expect(s.alerts[0]).toMatchObject({ kind: 'radar.planb', simulated: true, text: 'Plan B ready for 1 household (simulated feed)' });
    expect(feed(s, event('radar.due', {}))).toBe(s);
    expect(feed(s, { type: 'book' })).toBe(s);
    let many = emptyFeed;
    for (let i = 0; i < KEEP_ALERTS + 5; i++) many = feed(many, event('radar.waitlist.stuck', {}, 't' + i));
    expect(many.alerts).toHaveLength(KEEP_ALERTS);
    expect(many.alerts[0].at).toBe('t' + (KEEP_ALERTS + 4));
  });
});

describe('the map', () => {
  const places = [
    { id: 'gate-1', kind: 'gate', name: { en: 'Gate 1' }, lat: 24.601, lng: 73.7, main: true },
    { id: 'temple', kind: 'landmark', name: { en: 'Hanuman temple' }, lat: 24.59, lng: 73.69 },
    { id: 'broken', kind: 'lot', name: { en: 'Lot X' } },
  ];
  test('pins are the marked places plus live positions, named and labelled', () => {
    const positions = feed(feed(emptyFeed, event('guest.location', { guestId: 'g2', lat: 24.6, lng: 73.7 })), event('driver.location', { driverId: '3', lat: 24.5, lng: 73.6, simulated: true })).positions;
    expect(pins(places, positions, guests).map(p => [p.key, p.kind, p.label, p.simulated])).toEqual([
      ['place:gate-1', 'gate', 'Gate 1', false], ['place:temple', 'landmark', 'Hanuman temple', false],
      ['guest:g2', 'guest', 'Gupta family', false], ['driver:3', 'driver', 'Driver 3', true],
    ]);
  });
  test('the map opens on the main gate, or on India when nothing is marked', () => {
    expect(centre(places)).toEqual({ lng: 73.7, lat: 24.601, zoom: 15 });
    expect(centre([])).toEqual({ lng: 78.9, lat: 22.5, zoom: 4 });
  });
});

describe('opening the room', () => {
  const id = 'abcdefghjkmn', key = 'k'.repeat(32);
  const storage = { getItem: k => (k === 'nimantran:' + id ? key : null) };
  test('the key comes from the link, or from the guest book this browser already opened', () => {
    expect(readPass(`#${id}.${key}`, null)).toEqual({ eventId: id, hostKey: key });
    expect(readPass(`#${id}`, storage)).toEqual({ eventId: id, hostKey: key });
    expect(readPass(`#${id}`, { getItem: () => { throw new Error('blocked'); } })).toEqual({ eventId: id, hostKey: '' });
    expect(readPass('#nope', storage)).toBeNull();
    expect(readPass('', storage)).toBeNull();
  });
});
