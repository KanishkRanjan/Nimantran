import test from 'node:test';
import assert from 'node:assert/strict';
import { overseasPlan, VISA_LINKS } from '../../src/risk/overseas.js';
import { instant, localIn, inBoth, withOffset, validZone } from '../../src/risk/zones.js';
import { BUNDLED } from '../../src/risk/data.js';
import { alerts, alert } from './fakes.js';

const NOW = Date.parse('2026-12-18T06:00:00Z');
const event = { eventId: 'event-zz1', tz: 'Asia/Kolkata', country: 'IN' };
const guest = { guestId: 'guest-london-1', tz: 'Europe/London', country: 'GB', language: 'en', flight: { number: 'ZZ101', airline: 'ZZ', from: 'London', to: 'Delhi', dep: '2026-12-25T21:30', arr: '2026-12-26T10:15' } };
const data = { ...BUNDLED, alerts: alerts(alert({ kind: 'flood', severity: 'Severe', areas: ['Greater London', 'London'], headline: 'Flooding possible across Greater London', url: 'https://severeweather.wmo.int/cap/zz-london-1.xml', onset: '2026-12-25T00:00:00+00:00', expires: '2026-12-28T00:00:00+00:00', source: { name: 'WMO Severe Weather Information Centre', url: 'https://severeweather.wmo.int/', checked: '2026-12-18T05:30:00.000Z' } })) };

test('the London guest\'s flow works end to end in English, with pickup times in both time zones', () => {
  const plan = overseasPlan({ event, guest, pickup: '2026-12-26T11:00' }, { now: NOW, data });
  assert.equal(plan.language, 'en');
  assert.deepEqual(plan.times.pickup.event, { tz: 'Asia/Kolkata', local: '2026-12-26T11:00' });
  assert.deepEqual(plan.times.pickup.guest, { tz: 'Europe/London', local: '2026-12-26T05:30' });
  assert.deepEqual(plan.times.departure.event, { tz: 'Asia/Kolkata', local: '2026-12-26T03:00' });
  assert.equal(plan.lines[0], 'Your pickup is at 2026-12-26 11:00 Asia/Kolkata (2026-12-26 05:30 Europe/London for you).');
  assert.equal(plan.risk.hazards[0].hazard, 'heavy rain');
  assert.match(plan.risk.reasons[0], /WMO Severe Weather Information Centre alert: Flooding possible across Greater London/);
  assert.ok(plan.risk.sources.some(s => s.url === 'https://severeweather.wmo.int/cap/zz-london-1.xml'));
  assert.deepEqual(plan.visa.links, VISA_LINKS); assert.equal(plan.visa.remindOn, null);
});

test('the visa reminder links only to official sites and gives no advice', () => {
  const { visa } = overseasPlan({ event, guest }, { now: NOW, data });
  for (const l of visa.links) assert.match(l.url, /^https:\/\/[a-z.]*(gov\.in)\//);
  assert.match(visa.text, /gives no visa advice/);
});

test('a guest in the event\'s own country gets no visa reminder', () => {
  assert.equal(overseasPlan({ event, guest: { ...guest, country: 'IN', tz: 'Asia/Kolkata' } }, { now: NOW, data }).visa, null);
});

test('time zones convert with daylight saving and half-hour offsets', () => {
  assert.equal(localIn(instant('2026-07-01T12:00', 'Europe/London'), 'Asia/Kolkata'), '2026-07-01T16:30');
  assert.equal(inBoth('2026-12-26T11:00', 'Asia/Kolkata', 'Asia/Kolkata', 'America/New_York').guest.local, '2026-12-26T00:30');
  assert.equal(withOffset('2026-12-26T11:00', 'Asia/Kolkata'), '2026-12-26T11:00+05:30');
  assert.equal(validZone('Mars/Base'), false);
});

test('an unknown time zone is refused', () => {
  assert.throws(() => overseasPlan({ event, guest: { ...guest, tz: 'Mars/Base' } }, { now: NOW, data }), /Unknown time zone/);
});

test('an event outside India gets no visa reminder, since only India\'s official links are known', () => {
  assert.equal(overseasPlan({ event: { ...event, country: 'GB', tz: 'Europe/London' }, guest: { ...guest, country: 'IN', tz: 'Asia/Kolkata' } }, { now: NOW, data }).visa, null);
});
