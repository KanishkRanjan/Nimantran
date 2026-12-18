import { test } from 'node:test'; import assert from 'node:assert/strict'; import { Book, Problem, lastStart, SESSION_TYPES, ROLES, MAX_SESSIONS, MAX_HOSTS } from '../src/event.js'; import { packCars } from '../web/plan.js';
const NOW = Date.parse('2026-12-26T09:00:00+05:30');
const details = { title: 'Meera and Aarav', hosts: [{ name: 'Sharma family', phone: '98765 43210' }], venue: 'Lake Garden', city: 'Udaipur', sessions: [{ type: 'main', start: '2026-12-27T17:00' }], lang: 'hi' };
const fly = { mode: 'flight', number: 'nv 214', dep: '2026-12-26T14:00', arr: '2026-12-26T15:20', drop: 'Airport' };
const train = { label: 'Night train', mode: 'train', number: '12963', dep: '2026-12-26T19:00', arr: '2026-12-27T07:40', drop: 'Station', seats: 6, changes: 0 };
const car = { label: 'Shared car', mode: 'road', dep: '2026-12-26T12:00', arr: '2026-12-26T23:30', seats: 10, changes: 0 };
function setup(...guests) { const m = new Map(), copy = v => v && structuredClone(v); const b = new Book({ get: k => copy(m.get(k)), put: (k, v) => m.set(k, copy(v)), delete: k => m.delete(k), list: p => [...m].filter(([k]) => k.startsWith(p)).map(([, v]) => copy(v)) }, () => NOW); b.create(details, 'x', 'secret'); if (guests.length) b.act('guests.add', { guests: guests.map(g => ({ size: 2, rsvp: 'yes', trip: fly, ...g })) }); return b; }
const setupGuest = b => { b.act('guests.add', { guests: [{ name: 'Viewer', size: 1 }] }); return b.guests().find(g => g.name === 'Viewer').token; };
const by = (b, n) => b.guests().find(g => g.name === n), KEY = 'flight|NV214|2026-12-26';
const fails = (fn, status, re = /./) => assert.throws(fn, e => e instanceof Problem && e.status === status && re.test(e.message));
const approve = (b, options) => { b.act('replan.draft', { key: KEY, options }); b.act('replan.approve', { id: b.replans()[0].id }); };

test('the host view never includes the key', () => assert.ok(!JSON.stringify(setup().hostView()).includes('secret')));
test('a replan holds seats, respects older guests and leaves the rest to the family', () => {
  const b = setup({ name: 'Nani', elder: true, size: 4 }, { name: 'Dev', size: 5 }, { name: 'Ritu', size: 5 }, { name: 'Late', size: 3 });
  approve(b, [train, car]); const o = n => by(b, n).plan.option;
  assert.equal(o('Nani'), 'o1'); assert.equal(o('Dev'), 'o2'); assert.equal(o('Ritu'), 'o2'); assert.equal(o('Late'), null); assert.equal(by(b, 'Late').plan.state, 'help');
  assert.deepEqual(b.hostView().replans[0].used, { o1: 4, o2: 10 });
  fails(() => b.act('plan.assign', { id: by(b, 'Late').id, option: 'o1' }), 409, /2 seats/);
});
test('approval stops if the guest book changed after the draft', () => {
  const b = setup({ name: 'A' }, { name: 'B' }); b.act('replan.draft', { key: KEY, options: [train] }); const id = b.replans()[0].id;
  b.act('guest.remove', { id: by(b, 'A').id }); fails(() => b.act('replan.approve', { id }), 409, /changed/); assert.equal(by(b, 'B').plan, undefined);
  b.act('replan.approve', { id }); b.act('replan.approve', { id }); assert.equal(by(b, 'B').plan.state, 'planned');
});
test('a guest confirms once, and only the plan they saw', () => {
  const b = setup({ name: 'A' }); approve(b, [train]); const t = by(b, 'A').token;
  fails(() => b.guestAct(t, 'confirm', { option: 'o9' }), 409); b.guestAct(t, 'confirm', { option: 'o1' }); b.guestAct(t, 'confirm', { option: 'o1' });
  assert.equal(by(b, 'A').trip.number, '12963'); assert.equal(by(b, 'A').plan.state, 'confirmed'); assert.equal(b.hostView().cars[0].from, 'Station');
});
test('asking for help frees the seats', () => { const b = setup({ name: 'A', size: 4 }, { name: 'B', size: 4 }); approve(b, [train]); const held = b.guests().find(g => g.plan.option), other = b.guests().find(g => !g.plan.option); b.guestAct(held.token, 'help'); b.act('plan.assign', { id: other.id, option: 'o1' }); assert.equal(b.guest(other.id).plan.option, 'o1'); });
test('a replacement can be cancelled too', () => { const b = setup({ name: 'A' }); approve(b, [train]); b.act('plan.confirm', { id: by(b, 'A').id }); b.act('replan.draft', { key: 'train|12963|2026-12-26', options: [car] }); b.act('replan.approve', { id: b.replans().find(r => r.status === 'draft').id }); assert.equal(by(b, 'A').plan.state, 'planned'); });
test('a guest sees only their own details', () => { const b = setup({ name: 'A' }, { name: 'Private Person', phone: '9876500000' }); const v = JSON.stringify(b.guestView(by(b, 'A').token)); assert.ok(!v.includes('Private') && !v.includes('9876500000') && !v.includes('secret')); fails(() => b.guestView('x'.repeat(20)), 404); });
test('bad input is refused and a bad list saves nothing', () => { const b = setup(); fails(() => b.act('guests.add', { guests: [{ name: 'Ok', size: 1 }, { name: '', size: 1 }] }), 400, /Line 2/); assert.equal(b.guests().length, 0); for (const g of [{ name: 'A', size: 0 }, { name: 'A', size: 1, phone: '12' }, { name: 'A', size: 1, rsvp: 'yes', trip: { ...fly, arr: fly.dep } }]) fails(() => b.act('guests.add', { guests: [g] }), 400); fails(() => b.act('constructor'), 400); });
test('cars never carry more than 6, even for a household of 14', () => { const c = packCars([{ id: 1, size: 14, arr: 0, drop: 'Station' }, { id: 2, size: 4, arr: 50, drop: 'Station' }, { id: 3, size: 2, arr: 200, drop: 'Station' }]); assert.ok(c.every(x => x.load <= 6)); assert.equal(c.reduce((n, x) => n + x.load, 0), 20); assert.equal(c.length, 4); });
test('no car is sent to meet a cancelled flight or someone already here', () => {
  const b = setup({ name: 'A', size: 4 }, { name: 'B', size: 4 }); assert.ok(b.hostView().cars.every(c => c.from === 'Airport')); approve(b, [train]);
  const cars = b.hostView().cars; assert.equal(cars.length, 1); assert.equal(cars[0].from, 'Station'); assert.equal(cars[0].load, 4);
  b.act('guest.arrived', { id: b.guests().find(g => g.plan.option).id }); assert.equal(b.hostView().cars.length, 0);
});
test('a household that grows can’t push a route past its seats', () => {
  for (const grow of [(b, g, size) => b.guestAct(g.token, 'rsvp', { rsvp: 'yes', size, trip: g.trip }), (b, g, size) => b.act('guest.save', { ...g, size })]) {
    const b = setup({ name: 'A', size: 3 }, { name: 'B', size: 2 }); approve(b, [train]);
    grow(b, by(b, 'A'), 4); assert.equal(by(b, 'A').plan.option, 'o1'); assert.equal(b.hostView().replans[0].used.o1, 6);
    grow(b, by(b, 'A'), 5); assert.equal(by(b, 'A').plan.state, 'help'); assert.equal(by(b, 'A').plan.why, 'noseats'); assert.equal(b.hostView().replans[0].used.o1, 2);
  }
});
test('a mistyped past date can’t trigger the erase timer', () => {
  const b = setup(); fails(() => b.act('event.save', { ...details, sessions: [{ type: 'main', start: '2020-12-27T17:00' }] }), 400, /passed/); assert.equal(b.meta.start, '2026-12-27T17:00');
  b.now = () => Date.parse('2026-12-29T09:00:00+05:30'); b.act('event.save', { ...details, venue: 'New Garden' }); assert.equal(b.meta.venue, 'New Garden');
});
test('empty data is refused, not a crash', () => { const b = setup({ name: 'A' }); for (const t of ['guests.add', 'guest.save', 'event.save', 'replan.draft']) assert.throws(() => b.act(t, null), Problem); assert.throws(() => b.guestAct(by(b, 'A').token, 'rsvp', null), Problem); });
test('correcting the time of a cancelled journey keeps the new plan', () => {
  for (const edit of [(b, g, trip) => b.guestAct(g.token, 'rsvp', { rsvp: 'yes', size: 2, trip }), (b, g, trip) => b.act('guest.save', { ...g, trip })]) { const b = setup({ name: 'A' }); approve(b, [train]); edit(b, by(b, 'A'), { ...fly, arr: '2026-12-26T15:35' }); assert.equal(by(b, 'A').plan?.option, 'o1'); assert.equal(by(b, 'A').plan.state, 'planned'); }
});
test('anyone who joins a cancelled journey after the plan is approved is flagged for the family', () => {
  const b = setup({ name: 'A' }, { name: 'Late', rsvp: 'none' }, { name: 'Moved', trip: { ...fly, number: 'NV999' } }); approve(b, [train]);
  b.guestAct(by(b, 'Late').token, 'rsvp', { rsvp: 'yes', size: 2, trip: fly }); b.act('guest.save', { ...by(b, 'Moved'), trip: fly }); b.act('guests.add', { guests: [{ name: 'New', size: 1, rsvp: 'yes', trip: fly }] });
  for (const n of ['Late', 'Moved', 'New']) assert.equal(by(b, n).plan?.state, 'help', n);
  assert.deepEqual(b.hostView().cars.map(c => c.from), ['Station']); b.act('plan.assign', { id: by(b, 'Late').id, option: 'o1' }); assert.equal(by(b, 'Late').plan.state, 'planned');
  b.act('guest.save', { ...by(b, 'New'), trip: { ...fly, number: 'NV777' } }); assert.equal(by(b, 'New').plan, undefined);
});
test('a page left open on an older plan can’t confirm a newer one', () => {
  const b = setup({ name: 'A' }), t = by(b, 'A').token; approve(b, [train]); const old = b.guestView(t).plan; b.now = () => NOW + 1000; b.act('replan.draft', { key: KEY, options: [car] }); b.act('replan.approve', { id: b.replans().find(r => r.status === 'draft').id });
  const now = b.guestView(t).plan; assert.equal(now.option.id, old.option.id); fails(() => b.guestAct(t, 'confirm', { option: old.option.id, plan: old.id }), 409, /changed/); b.guestAct(t, 'confirm', { option: now.option.id, plan: now.id }); assert.equal(by(b, 'A').trip.mode, 'road');
});
test('a number typed before switching to road is dropped', () => { const b = setup({ name: 'A' }); approve(b, [{ ...car, number: '12' }]); assert.equal(b.replans()[0].options[0].number, ''); });
test('an event keeps several sessions in time order, each with its own time and place', () => {
  const b = setup(), sessions = [{ type: 'main', start: '2026-12-28T11:00', place: 'Temple lawn' }, { type: 'evening', name: 'Music night', start: '2026-12-27T19:00' }, { type: 'arrival', start: '2026-12-27T12:00' }];
  b.act('event.save', { ...details, sessions }); const s = b.meta.sessions;
  assert.deepEqual(s.map(x => [x.type, x.start, x.place, x.name]), [['arrival', '2026-12-27T12:00', '', ''], ['evening', '2026-12-27T19:00', '', 'Music night'], ['main', '2026-12-28T11:00', 'Temple lawn', '']]);
  assert.equal(b.meta.start, '2026-12-27T12:00'); assert.equal(new Set(s.map(x => x.id)).size, 3);
  b.act('event.save', { ...details, sessions: s.map(x => x.type === 'main' ? { ...x, place: 'Garden' } : x) }); assert.deepEqual(b.meta.sessions.map(x => x.id), s.map(x => x.id));
  assert.equal(lastStart(b.meta), Date.parse('2026-12-28T11:00:00+05:30') / 60000);
  assert.deepEqual(b.guestView(setupGuest(b)).event.sessions.map(x => x.type), ['arrival', 'evening', 'main']);
});
test('a re-plan has to arrive before the first session', () => {
  const b = setup({ name: 'A' }); b.act('event.save', { ...details, sessions: [{ type: 'arrival', start: '2026-12-27T06:00' }, ...details.sessions] }); approve(b, [train]);
  assert.equal(by(b, 'A').plan.option, null); assert.equal(by(b, 'A').plan.state, 'help');
});
test('a session can’t be moved into the past, but one already over can stay', () => {
  const b = setup(); fails(() => b.act('event.save', { ...details, sessions: [...details.sessions, { type: 'closing', start: '2026-12-25T10:00' }] }), 400, /passed/);
  b.act('event.save', { ...details, sessions: [{ type: 'arrival', start: '2026-12-26T10:00' }, ...details.sessions] }); b.now = () => Date.parse('2026-12-26T12:00:00+05:30');
  b.act('event.save', { ...b.meta, venue: 'New Garden' }); assert.equal(b.meta.venue, 'New Garden');
});
test('sessions and hosts are checked and capped', () => {
  const b = setup(), many = n => Array.from({ length: n }, (_, i) => ({ type: 'daytime', name: 'Host ' + i, start: '2026-12-27T1' + (i % 10) + ':00' }));
  for (const sessions of [[], undefined, many(MAX_SESSIONS + 1), [{ type: 'party', start: '2026-12-27T10:00' }], [{ type: 'main', start: 'tomorrow' }], [{ type: 'main', start: '2031-01-01T10:00' }]]) fails(() => b.act('event.save', { ...details, sessions }), 400);
  for (const hosts of [[], many(MAX_HOSTS + 1), [{ name: '' }], [{ name: 'A', role: 'boss' }], [{ name: 'A', phone: '12' }]]) fails(() => b.act('event.save', { ...details, hosts }), 400);
  b.act('event.save', { ...details, hosts: [{ name: 'Asha', phone: '98765 43210', role: 'coordinator' }, { name: 'Ravi' }] });
  assert.deepEqual(b.meta.hosts.map(h => [h.name, h.phone, h.role]), [['Asha', '919876543210', 'coordinator'], ['Ravi', '', 'lead']]);
  assert.deepEqual([SESSION_TYPES.length, ROLES.length], [5, 3]);
});

test('a guest sees the first host and the first host with a phone, not every host', () => {
  const b = setup({ name: 'A' }); b.act('event.save', { ...details, hosts: [{ name: 'Ravi' }, { name: 'Asha', phone: '15550001111', role: 'coordinator' }, { name: 'Dev', phone: '15550002222', role: 'helper' }] });
  assert.deepEqual(b.guestView(by(b, 'A').token).event.hosts, [{ name: 'Ravi', phone: '', role: 'lead' }, { name: 'Asha', phone: '15550001111', role: 'coordinator' }]);
  b.act('event.save', { ...details, hosts: [{ name: 'Asha', phone: '15550001111' }, { name: 'Dev', phone: '15550002222' }] });
  assert.deepEqual(b.guestView(by(b, 'A').token).event.hosts.map(h => h.name), ['Asha']);
});
