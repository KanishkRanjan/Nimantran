import { test, after, beforeEach } from 'node:test'; import assert from 'node:assert/strict';
import { DeleteTableCommand } from '@aws-sdk/client-dynamodb'; import { PutCommand, GetCommand } from '@aws-sdk/lib-dynamodb';
import { store, ist, details, trip } from '../core/setup.js';
import { handler as api } from '../../src/api.js';
import { deps, arrive, share, stopSharing, guestArrival, setWelcome, listArrivals, walk, walkPath, travelDays, nextSession, syncFences, deviceId, fenceId, SOURCE, FENCE_METRES, WALK_STEPS, handler } from '../../src/maps/arrivals.js';

const { createBook, change, read, ddb, TABLE } = store;
after(() => ddb.send(new DeleteTableCommand({ TableName: TABLE })));

const DAY = 86400000, TRAVEL_DAY = Date.now() + DAY, FAR = Date.now() + 20 * DAY;
const GATE_1 = { id: 'gate-1', kind: 'gate', name: { en: 'Gate 1' }, lat: 24.6, lng: 73.7, main: true, stepFree: false };
const GATE_2 = { id: 'gate-2', kind: 'gate', name: { en: 'Gate 2', hi: 'गेट 2' }, lat: 24.601, lng: 73.702, main: false, stepFree: true };
const LOT = { id: 'lot-b', kind: 'lot', name: { en: 'Lot B' }, lat: 24.602, lng: 73.703, gate: 'gate-2', stepFree: true };

let sent;
beforeEach(() => {
  sent = [];
  const client = { send: async c => { sent.push({ type: c.constructor.name, input: c.input }); return c.constructor.name === 'PutEventsCommand' ? { FailedEntryCount: 0 } : { Errors: [] }; } };
  Object.assign(deps, { location: () => client, bus: () => client, pause: async () => {}, tracker: () => 'guests', fences: () => 'venues' });
});
const of = type => sent.filter(s => s.type === type).map(s => s.input);
const events = kind => of('PutEventsCommand').map(i => i.Entries[0]).filter(e => e.DetailType === kind).map(e => ({ source: e.Source, ...JSON.parse(e.Detail) }));

async function event(guests, places = [GATE_1, GATE_2, LOT]) {
  const { id, key } = await createBook(details());
  await change(id, b => b.act('guests.add', { guests }));
  const meta = (await ddb.send(new GetCommand({ TableName: TABLE, Key: { pk: 'E#' + id, sk: 'META' } }))).Item;
  for (const place of places) await ddb.send(new PutCommand({ TableName: TABLE, Item: { pk: 'E#' + id, sk: 'PLACE#' + place.id, place, ttl: meta.ttl } }));
  const list = await read(id, b => b.guests());
  const by = name => list.find(g => g.name === name);
  return { id, key, by };
}
const coming = (name, size = 1, more = {}) => ({ name, size, rsvp: 'yes', trip, ...more });
const enter = (eventId, guestId, gateId, more = {}) => ({ EventType: 'ENTER', DeviceId: deviceId(eventId, guestId), GeofenceId: fenceId(eventId, gateId), SampleTime: new Date().toISOString(), Position: [73.702, 24.601], ...more });
const headcount = id => read(id, b => b.guests().filter(g => g.arrived).reduce((n, g) => n + g.size, 0));

test('a geofence ENTER marks the guest arrived once, alerts the hosts for an elder and raises the headcount by the household', async () => {
  const { id, by } = await event([coming('Nani ji and Nana ji', 2, { elder: true }), coming('Rohan', 1)]);
  const nani = by('Nani ji and Nana ji');
  assert.equal(await headcount(id), 0);
  const said = await arrive(enter(id, nani.id, 'gate-2'));
  assert.equal(await headcount(id), 2);
  assert.deepEqual(said, { eventId: id, guestId: nani.id, gate: 'Gate 2', gateId: 'gate-2', size: 2, elder: true, vip: false, alert: true });
  assert.deepEqual(events('guest.arrived'), [{ source: SOURCE, ...said }]);
  assert.equal(await arrive(enter(id, nani.id, 'gate-2')), null, 'a second ENTER changes nothing');
  assert.equal(await headcount(id), 2);
  assert.equal(events('guest.arrived').length, 1, 'and alerts nobody twice');
  assert.deepEqual(of('BatchDeleteDevicePositionHistoryCommand'), [{ TrackerName: 'guests', DeviceIds: [deviceId(id, nani.id)] }], 'tracking stops at arrival');
});

test('only older and VIP guests raise an alert; every arrival is still reported', async () => {
  const { id, by } = await event([coming('Rohan'), coming('Chief guest')]);
  await setWelcome(id, { guestId: by('Chief guest').id, vip: true });
  assert.equal((await arrive(enter(id, by('Rohan').id, 'gate-1'))).alert, false);
  const vip = await arrive(enter(id, by('Chief guest').id, 'gate-1'));
  assert.equal(vip.alert, true); assert.equal(vip.vip, true); assert.equal(vip.gate, 'Gate 1');
  assert.equal(events('guest.arrived').length, 2);
});

test('exits, fences of another event, unknown guests and guests not coming are ignored', async () => {
  const a = await event([coming('A'), { name: 'Maybe', size: 1, rsvp: 'none' }]), b = await event([coming('B')]);
  assert.equal(await arrive(enter(a.id, a.by('A').id, 'gate-1', { EventType: 'EXIT' })), null);
  assert.equal(await arrive(enter(a.id, a.by('A').id, 'gate-1', { GeofenceId: fenceId(b.id, 'gate-1') })), null);
  assert.equal(await arrive(enter(a.id, 'nosuchguest', 'gate-1')), null);
  assert.equal(await arrive(enter('abcdefghjkmn', 'nosuchguest', 'gate-1', { GeofenceId: fenceId('abcdefghjkmn', 'gate-1') })), null);
  assert.equal(await arrive(enter(a.id, a.by('Maybe').id, 'gate-1')), null);
  assert.equal(await arrive({ EventType: 'ENTER', DeviceId: 'nodot', GeofenceId: 'nodot' }), null);
  assert.equal(await headcount(a.id), 0); assert.equal(sent.length, 0);
});

test('a simulated walk is labelled simulated all the way to the arrival', async () => {
  const { id, by } = await event([coming('Nani ji', 2, { elder: true })]), nani = by('Nani ji');
  const r = await walk(id, { guestId: nani.id, gate: 'gate-2' });
  assert.deepEqual(r, { walked: true, gate: 'gate-2', simulated: true });
  const updates = of('BatchUpdateDevicePositionCommand');
  assert.equal(updates.length, WALK_STEPS + 1);
  assert.ok(updates.every(u => u.TrackerName === 'guests' && u.Updates[0].PositionProperties.simulated === 'yes'));
  assert.deepEqual(updates.at(-1).Updates[0].Position, [GATE_2.lng, GATE_2.lat], 'the walk ends at the gate');
  assert.ok(events('guest.location').every(p => p.simulated === true && p.guestId === nani.id));
  const said = await arrive(enter(id, nani.id, 'gate-2', { PositionProperties: { eventId: id, guestId: nani.id, simulated: 'yes' } }));
  assert.equal(said.simulated, true);
});

test('the walk starts outside the fence and ends inside it', () => {
  const path = walkPath(GATE_2), metres = p => Math.hypot(p.lat - GATE_2.lat, p.lng - GATE_2.lng) * 111320;
  assert.ok(metres(path[0]) > FENCE_METRES * 2); assert.ok(metres(path.at(-1)) < 1);
  assert.ok(path.every((p, i) => !i || metres(p) < metres(path[i - 1])), 'each step is closer');
});

test('a walk needs a gate, a guest who is coming and has not reached', async () => {
  const bare = await event([coming('A')], []);
  await assert.rejects(walk(bare.id, { guestId: bare.by('A').id }), { status: 409, message: 'Mark a gate first, or load the demo venue.' });
  const { id, by } = await event([coming('A'), { name: 'No', size: 1, rsvp: 'no' }]);
  await assert.rejects(walk(id, { guestId: by('No').id }), { status: 409 });
  await arrive(enter(id, by('A').id, 'gate-1'));
  await assert.rejects(walk(id, { guestId: by('A').id }), { status: 409, message: 'They’ve already reached.' });
  await assert.rejects(walk(id, {}), { status: 400 });
});

test('sharing needs consent, a reply of yes and a travel day, and stops at arrival', async () => {
  const { id, by } = await event([coming('A'), { name: 'Maybe', size: 1, rsvp: 'none' }]), a = by('A'), here = { lat: 24.7, lng: 73.7, accuracy: 20 };
  await assert.rejects(share(id, by('Maybe').token, { ...here, consent: true }, TRAVEL_DAY), { status: 409, message: 'Reply to the invitation first.' });
  await assert.rejects(share(id, a.token, here, TRAVEL_DAY), { status: 409, message: 'Agree to share your location first.' });
  await assert.rejects(share(id, a.token, { ...here, consent: true }, Date.now()), { status: 409, message: 'Your location is shared only on the days you travel.' });
  await assert.rejects(share(id, a.token, { ...here, consent: true }, FAR), { status: 409 });
  await assert.rejects(share(id, a.token, { lat: 'x', lng: 1, consent: true }, TRAVEL_DAY), { status: 400 });
  assert.equal(sent.length, 0, 'nothing reaches Amazon Location before consent');

  assert.deepEqual(await share(id, a.token, { ...here, consent: true }, TRAVEL_DAY), { sharing: true });
  assert.deepEqual(await share(id, a.token, here, TRAVEL_DAY), { sharing: true }, 'consent is asked once');
  const [first] = of('BatchUpdateDevicePositionCommand');
  assert.deepEqual(first.Updates[0].Position, [73.7, 24.7]); assert.deepEqual(first.Updates[0].Accuracy, { Horizontal: 20 });
  assert.deepEqual(first.Updates[0].PositionProperties, { eventId: id, guestId: a.id });
  assert.deepEqual(events('guest.location')[0], { source: SOURCE, eventId: id, guestId: a.id, lat: 24.7, lng: 73.7 });
  assert.equal((await listArrivals(id))[a.id].sharing, true);

  await arrive(enter(id, a.id, 'gate-1'));
  assert.equal((await listArrivals(id))[a.id].sharing, false);
  await assert.rejects(share(id, a.token, here, TRAVEL_DAY), { status: 409, message: 'You’ve reached, so your location isn’t shared any more.' });
});

test('a guest can stop sharing, which deletes the tracker history', async () => {
  const { id, by } = await event([coming('A')]), a = by('A');
  await share(id, a.token, { lat: 24.7, lng: 73.7, consent: true }, TRAVEL_DAY);
  assert.deepEqual(await stopSharing(id, a.token, TRAVEL_DAY), { sharing: false });
  assert.deepEqual(of('BatchDeleteDevicePositionHistoryCommand'), [{ TrackerName: 'guests', DeviceIds: [deviceId(id, a.id)] }]);
  await assert.rejects(share(id, a.token, { lat: 24.7, lng: 73.7 }, TRAVEL_DAY), { status: 409, message: 'Agree to share your location first.' });
  assert.deepEqual(await share(id, a.token, { stop: true }, TRAVEL_DAY), { sharing: false });
});

test('a geofence is kept per gate and only rewritten when the gates change', async () => {
  const { id } = await event([coming('A')]);
  await syncFences(id); await syncFences(id);
  const puts = of('BatchPutGeofenceCommand');
  assert.equal(puts.length, 1);
  assert.deepEqual(puts[0], { CollectionName: 'venues', Entries: [
    { GeofenceId: fenceId(id, 'gate-1'), Geometry: { Circle: { Center: [73.7, 24.6], Radius: FENCE_METRES } } },
    { GeofenceId: fenceId(id, 'gate-2'), Geometry: { Circle: { Center: [73.702, 24.601], Radius: FENCE_METRES } } }] }, 'lots and landmarks get no fence');
  await ddb.send(new PutCommand({ TableName: TABLE, Item: { pk: 'E#' + id, sk: 'PLACE#gate-2', place: { ...GATE_2, kind: 'landmark' } } }));
  await syncFences(id);
  assert.deepEqual(of('BatchDeleteGeofenceCommand'), [{ CollectionName: 'venues', GeofenceIds: [fenceId(id, 'gate-2')] }]);
});

test('a refusal from Amazon Location or EventBridge is an error, not a silent success', async () => {
  const { id, by } = await event([coming('A')]);
  deps.location = () => ({ send: async () => ({ Errors: [{ DeviceId: 'x', Error: { Code: 'ValidationException' } }] }) });
  await assert.rejects(walk(id, { guestId: by('A').id }), { name: 'LocationRefused' });
  deps.location = () => ({ send: async () => ({ Errors: [] }) }); deps.bus = () => ({ send: async () => ({ FailedEntryCount: 1, Entries: [{ ErrorCode: 'x' }] }) });
  await assert.rejects(arrive(enter(id, by('A').id, 'gate-1')), { name: 'EventRefused' });
});

test('after arriving, a guest sees their own table, room, gate and next session, and nobody else’s', async () => {
  const { id, by } = await event([coming('A'), coming('B')]), a = by('A'), b = by('B');
  await setWelcome(id, { guestId: a.id, table: '7', room: '204' });
  await setWelcome(id, { guestId: b.id, table: '9', room: '310', vip: true });
  assert.deepEqual(await guestArrival(id, a.token, TRAVEL_DAY), { arrived: false, travelDay: true, sharing: false }, 'nothing before arrival');
  await arrive(enter(id, a.id, 'gate-2'));
  const mine = await guestArrival(id, a.token);
  const start = details().sessions[0].start;
  assert.deepEqual(mine, { arrived: true, travelDay: false, sharing: false, gate: { en: 'Gate 2', hi: 'गेट 2' }, table: '7', room: '204', next: { start: (await read(id, b => b.meta.start)), name: null, place: 'Hall' } });
  assert.equal(start.slice(0, 10), mine.next.start.slice(0, 10));
  assert.ok(!JSON.stringify(mine).includes('310') && !JSON.stringify(mine).includes(b.id));
});

test('the host sets a table, a room and VIP, and can clear them', async () => {
  const { id, by } = await event([coming('A')]), a = by('A');
  assert.deepEqual((await setWelcome(id, { guestId: a.id, table: ' 7 ', room: '204', vip: true }))[a.id], { table: '7', room: '204', vip: true, sharing: false, gate: null });
  assert.deepEqual((await setWelcome(id, { guestId: a.id, table: '', room: null, vip: false }))[a.id], { table: null, room: null, vip: false, sharing: false, gate: null });
  await assert.rejects(setWelcome(id, { guestId: a.id, table: 'x'.repeat(41) }), { status: 400 });
  await assert.rejects(setWelcome(id, { guestId: 'nosuchguest' }), { status: 404 });
});

test('travel days are the trip, a chosen new route, and the day before and of each session', async () => {
  const { id, by } = await event([coming('A')]);
  const days = await read(id, b => [...travelDays(b, b.guest(by('A').id))].sort());
  const start = details().sessions[0].start.slice(0, 10), before = new Date(Date.parse(start) - DAY).toISOString().slice(0, 10);
  assert.deepEqual(days, [...new Set([trip.dep.slice(0, 10), trip.arr.slice(0, 10), before, start])].sort());
  const sessions = [{ id: 's1', type: 'daytime', name: 'Haldi', start: '2027-01-10T10:00', place: 'Lawn' }, { id: 's2', type: 'main', name: '', start: '2027-01-11T19:00', place: '' }];
  assert.deepEqual(nextSession({ sessions, venue: 'Hall' }, Date.parse('2027-01-10T12:00+05:30')), { start: '2027-01-11T19:00', name: null, place: 'Hall' });
  assert.deepEqual(nextSession({ sessions, venue: 'Hall' }, Date.parse('2027-01-01T12:00+05:30')).name, 'Haldi');
  assert.equal(nextSession({ sessions, venue: 'Hall' }, Date.parse('2027-02-01T12:00+05:30')), null);
});

test('the routes check the host key and the guest link', async () => {
  const { id, key, by } = await event([coming('A')]), a = by('A');
  const call = async (method, path, token, body) => { const r = await api({ rawPath: path, headers: { ...(token && { authorization: 'Bearer ' + token }), ...(body && { 'content-type': 'application/json' }) }, body: body && JSON.stringify(body), requestContext: { requestId: 'r', http: { method, sourceIp: '10.9.9.9' } } }); return { status: r.statusCode, ...JSON.parse(r.body) }; };
  assert.equal((await call('GET', `/api/e/${id}/arrivals`, 'a'.repeat(32))).status, 404);
  assert.equal((await call('GET', `/api/e/${id}/arrivals`, a.token)).status, 404, 'a guest link is not a host key');
  assert.equal((await call('POST', `/api/e/${id}/arrivals`, key, { type: 'welcome.put', data: { guestId: a.id, table: '3' } })).guests[a.id].table, '3');
  assert.deepEqual((await call('POST', `/api/e/${id}/arrivals`, key, { type: 'nope' })).status, 400);
  assert.deepEqual(await call('GET', `/api/g/${id}/arrival`, a.token), { status: 200, arrived: false, travelDay: false, sharing: false });
  assert.equal((await call('GET', `/api/g/${id}/arrival`, key)).status, 404, 'a host key is not a guest link');
  assert.equal((await call('POST', `/api/g/${id}/location`, a.token, { lat: 1, lng: 1 })).status, 409);
});

test('the Lambda handler takes the EventBridge geofence event', async () => {
  const { id, by } = await event([coming('A', 3)]);
  await handler({ source: 'aws.geo', 'detail-type': 'Location Geofence Event', detail: enter(id, by('A').id, 'gate-1') });
  assert.equal(await headcount(id), 3);
});
