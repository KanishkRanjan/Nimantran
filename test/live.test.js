import { test, mock } from 'node:test'; import assert from 'node:assert/strict';
import { follow, batched, headline, PROTOCOL } from '../web/live.js';

function sockets() {
  const made = [];
  class Socket { constructor(url, protocols) { this.url = url; this.protocols = protocols; this.closed = false; made.push(this); } close() { this.closed = true; } }
  return { Socket, made };
}

test('the page opens /live on its own host, offering the protocol and its pass', () => {
  const { Socket, made } = sockets(), heard = [];
  follow({ role: 'host', eventId: 'abcdefghjkmn', token: 'k'.repeat(32), on: m => heard.push(m), Socket, where: { protocol: 'https:', host: 'nimantran.test' } });
  assert.equal(made[0].url, 'wss://nimantran.test/live');
  assert.deepEqual(made[0].protocols, [PROTOCOL, `host.abcdefghjkmn.${'k'.repeat(32)}`]);
  made[0].onopen(); made[0].onmessage({ data: '{"type":"book"}' });
  assert.deepEqual(heard, [{ type: 'open' }, { type: 'book' }]);
  follow({ role: 'guest', eventId: 'e', token: 't', on() {}, Socket, where: { protocol: 'http:', host: 'localhost:4331' } });
  assert.equal(made[1].url, 'ws://localhost:4331/live');
});

test('a dropped line comes back, waiting longer each time up to 30 seconds, and stops when asked', () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const { Socket, made } = sockets();
    const stop = follow({ role: 'host', eventId: 'e', token: 't', on() {}, Socket, where: { protocol: 'https:', host: 'h' } });
    const waits = [];
    for (let i = 0; i < 7; i++) {
      made.at(-1).onclose(); const before = made.length;
      let waited = 0; while (made.length === before) { mock.timers.tick(500); waited += 500; }
      waits.push(waited);
    }
    assert.deepEqual(waits, [1000, 2000, 4000, 8000, 16000, 30000, 30000]);
    made.at(-1).onopen(); made.at(-1).onclose(); mock.timers.tick(1000); assert.equal(made.length, 9);
    stop(); assert.ok(made.at(-1).closed); made.at(-1).onclose(); mock.timers.tick(60000); assert.equal(made.length, 9);
  } finally { mock.timers.reset(); }
});

test('a burst of nudges reloads once', () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    let runs = 0; const nudge = batched(() => runs++, 250);
    nudge(); nudge(); nudge(); mock.timers.tick(250); assert.equal(runs, 1);
    nudge(); mock.timers.tick(250); assert.equal(runs, 2);
  } finally { mock.timers.reset(); }
});

test('lane events read as one line for the hosts, with simulated feeds labelled', () => {
  const guests = [{ id: 'g1', name: 'Nani ji' }];
  const event = (kind, detail) => ({ type: 'event', kind, detail });
  assert.equal(headline(event('guest.arrived', { guestId: 'g1', gate: 'Gate 2' }), guests), 'Nani ji just reached Gate 2');
  assert.equal(headline(event('guest.arrived', { guestId: 'g1', gate: 'Gate 2', simulated: true }), guests), 'Nani ji just reached Gate 2 (simulated walk)');
  assert.equal(headline(event('guest.arrived', { guestId: 'zz' }), guests), 'A guest just reached the venue');
  assert.equal(headline(event('host.alert', { kind: 'replan.drafted', guestIds: ['g1'], simulated: true }), guests), 'A new travel plan is drafted for 1 household (simulated). Open it to approve.');
  assert.equal(headline(event('host.alert', { kind: 'late.arrival', guestId: 'g1', arr: '2027-01-11T20:00' }), guests), 'Nani ji will now arrive after the first session starts. Ring them.');
  assert.equal(headline(event('news.match', { story: { headline: 'Fog delays trains', status: 'reported' } })), 'Reported: Fog delays trains');
  assert.equal(headline(event('news.match', { story: { headline: 'Airport shut', status: 'confirmed' } })), 'Confirmed: Airport shut');
  assert.equal(headline(event('radar.planb', { guestIds: ['g1'], simulated: true })), 'Plan B ready for 1 household (simulated feed)');
  assert.equal(headline(event('radar.waitlist.stuck', { simulated: true })), 'A waitlisted ticket is still not confirmed (simulated feed)');
  assert.equal(headline(event('radar.due', {})), '');
  assert.equal(headline({ type: 'book' }), '');
});

test('pages served without CloudFront name the live address in a meta tag, and it wins over the page host', async () => {
  const { liveUrl } = await import('../web/live.js');
  const page = content => ({ querySelector: q => q === 'meta[name="nimantran-live"]' ? { content } : null });
  assert.equal(liveUrl({ protocol: 'https:', host: 'abc.execute-api.ap-southeast-2.amazonaws.com' }, page('wss://xyz.execute-api.ap-southeast-2.amazonaws.com/live')), 'wss://xyz.execute-api.ap-southeast-2.amazonaws.com/live');
  assert.equal(liveUrl({ protocol: 'https:', host: 'example.test' }, page('')), 'wss://example.test/live');
  assert.equal(liveUrl({ protocol: 'http:', host: 'localhost:4331' }, undefined), 'ws://localhost:4331/live');
  const opened = [];
  class Socket { constructor(url) { opened.push(url); } close() {} }
  follow({ role: 'host', eventId: 'e', token: 't', on() {}, Socket, where: { protocol: 'https:', host: 'h' }, page: page('wss://live.test/live') })();
  assert.deepEqual(opened, ['wss://live.test/live']);
});
