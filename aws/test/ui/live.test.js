import { test, after } from 'node:test'; import assert from 'node:assert/strict';
import { DeleteTableCommand } from '@aws-sdk/client-dynamodb'; import { GetCommand, PutCommand } from '@aws-sdk/lib-dynamodb';
import { store, details, trip } from '../core/setup.js';
import { handler as connect, admitConnection, credentials, livePk, PROTOCOL, CONNECTION_SECONDS } from '../../src/live/connect.js';
import { handler as fanout, fromStream, fromBus, recipients, connections, deps, NUDGE } from '../../src/live/fanout.js';

const { createBook, change, read, shard, ddb, TABLE } = store;
after(() => ddb.send(new DeleteTableCommand({ TableName: TABLE })));

async function event(n = 3) {
  const { id, key } = await createBook(details());
  await change(id, b => b.act('guests.add', { guests: Array.from({ length: n }, (_, i) => ({ name: 'G' + i, size: 1, rsvp: 'yes', trip })) }));
  const guests = await read(id, b => b.hostView().guests.sort((a, b2) => a.added - b2.added));
  return { id, key, guests };
}
const open = (role, id, token, connectionId) => connect({ headers: { 'Sec-WebSocket-Protocol': `${PROTOCOL}, ${role}.${id}.${token}` }, requestContext: { connectionId } });
const stored = connectionId => async id => (await ddb.send(new GetCommand({ TableName: TABLE, Key: { pk: livePk(id), sk: connectionId } }))).Item;
const record = (pk, sk, eventName = 'MODIFY') => ({ eventName, dynamodb: { Keys: { pk: { S: pk }, sk: { S: sk } } } });

function fakeSockets(gone = []) {
  const sent = [];
  deps.client = () => ({ send: async c => { const { ConnectionId, Data } = c.input; if (gone.includes(ConnectionId)) throw Object.assign(new Error('gone'), { name: 'GoneException' }); sent.push([ConnectionId, JSON.parse(Data)]); } });
  return sent;
}

test('the socket offers our protocol and a pass, nothing else counts', () => {
  assert.deepEqual(credentials(`${PROTOCOL}, host.abcdefghjkmn.${'a'.repeat(32)}`), { role: 'host', eventId: 'abcdefghjkmn', token: 'a'.repeat(32) });
  assert.equal(credentials(`host.abcdefghjkmn.${'a'.repeat(32)}`), null);
  assert.equal(credentials(`${PROTOCOL}, admin.abcdefghjkmn.${'a'.repeat(32)}`), null);
  assert.equal(credentials(`${PROTOCOL}, guest.abcdefghjkmn.short`), null);
  assert.equal(credentials(undefined), null);
});

test('a host key and a guest token open a connection; anything else is refused and stores nothing', async () => {
  const { id, key, guests } = await event(2), now = Date.parse('2026-12-18T10:00:00Z');
  const host = await open('host', id, key, 'conn-host');
  assert.deepEqual(host, { statusCode: 200, headers: { 'Sec-WebSocket-Protocol': PROTOCOL } });
  const h = await stored('conn-host')(id);
  assert.equal(h.role, 'host'); assert.equal(h.guestId, undefined);

  await admitConnection({ headers: { 'sec-websocket-protocol': `${PROTOCOL},guest.${id}.${guests[1].token}` }, requestContext: { connectionId: 'conn-g1' } }, now);
  const g = await stored('conn-g1')(id);
  assert.deepEqual([g.role, g.guestId, g.shard, g.ttl], ['guest', guests[1].id, shard(guests[1].id), now / 1000 + CONNECTION_SECONDS]);

  const refused = [
    await open('host', id, 'z'.repeat(32), 'bad-1'),
    await open('host', id, guests[0].token, 'bad-2'),
    await open('guest', id, 'z'.repeat(20), 'bad-3'),
    await open('guest', id, key, 'bad-4'),
    await open('guest', 'zzzzzzzzzzzz', guests[0].token, 'bad-5'),
    await connect({ headers: {}, requestContext: { connectionId: 'bad-6' } }),
  ];
  assert.ok(refused.every(r => r.statusCode === 403));
  for (const c of ['bad-1', 'bad-2', 'bad-3', 'bad-4', 'bad-6']) assert.equal(await stored(c)(id), undefined, c);
});

test('table changes become updates: hosts hear everything, guests only their shard or their own outreach', () => {
  assert.deepEqual(fromStream(record('E#abc', 'META')), [{ eventId: 'abc', to: { role: 'host' }, message: NUDGE }, { eventId: 'abc', to: { role: 'guest' }, message: NUDGE }]);
  assert.deepEqual(fromStream(record('E#abc', 'G#07')).map(u => u.to), [{ role: 'host' }, { role: 'guest', shard: 'G#07' }]);
  assert.deepEqual(fromStream(record('E#abc', 'R#r1', 'INSERT')).map(u => u.to), [{ role: 'host' }]);
  assert.deepEqual(fromStream(record('E#abc', 'O#plan1234#guest99')), [
    { eventId: 'abc', to: { role: 'host' }, message: { type: 'outreach', replanId: 'plan1234' } },
    { eventId: 'abc', to: { role: 'guest', guestId: 'guest99' }, message: NUDGE },
  ]);
  for (const [pk, sk] of [['E#abc', 'OUT#r1'], ['LIVE#abc', 'conn-1'], ['L#hash', 'L#api#1'], ['E#abc', 'LIVE#x']]) assert.deepEqual(fromStream(record(pk, sk)), [], sk);
});

test('lane events reach the hosts of that event only, with the event id taken out of the detail', () => {
  const news = { source: 'nimantran.news', 'detail-type': 'news.match', time: '2026-12-18T10:00:00Z', detail: { eventId: 'abc', guestIds: ['g1'], story: { headline: 'Fog delays trains', status: 'reported' } } };
  assert.deepEqual(fromBus(news), [{ eventId: 'abc', to: { role: 'host' }, message: { type: 'event', kind: 'news.match', source: 'nimantran.news', at: '2026-12-18T10:00:00Z', detail: { guestIds: ['g1'], story: { headline: 'Fog delays trains', status: 'reported' } } } }]);
  assert.deepEqual(fromBus({ ...news, source: 'aws.events' }), []);
  assert.deepEqual(fromBus({ ...news, detail: { guestIds: ['g1'] } }), []);
});

test('a guest never receives another guest’s data, only a nudge to reload their own view', () => {
  const conns = [
    { eventId: 'abc', connectionId: 'host', role: 'host' },
    { eventId: 'abc', connectionId: 'g1', role: 'guest', guestId: 'g1', shard: 'G#01' },
    { eventId: 'abc', connectionId: 'g2', role: 'guest', guestId: 'g2', shard: 'G#02' },
    { eventId: 'xyz', connectionId: 'other-host', role: 'host' },
  ];
  const arrived = { eventId: 'abc', to: { role: 'host' }, message: { type: 'event', kind: 'guest.arrived', detail: { guestId: 'g2', gate: 2 } } };
  const leak = { eventId: 'abc', to: { role: 'guest', guestId: 'g1' }, message: { type: 'event', detail: { phone: 'x' } } };
  const out = recipients([...fromStream(record('E#abc', 'G#01')), ...fromStream(record('E#abc', 'G#01')), arrived, leak, ...fromStream(record('E#abc', 'O#p1#g2'))], conns);
  const to = Object.fromEntries(out.map(o => [o.connectionId, o.messages]));
  assert.deepEqual(to.host, [NUDGE, arrived.message, { type: 'outreach', replanId: 'p1' }]);
  assert.deepEqual(to.g1, [NUDGE]);
  assert.deepEqual(to.g2, [NUDGE]);
  assert.equal(to['other-host'], undefined);
  for (const o of out.filter(o => o.connectionId.startsWith('g'))) assert.ok(o.messages.every(m => JSON.stringify(m) === JSON.stringify(NUDGE)));
});

test('stream batches and lane events are pushed to the right sockets, and dead sockets are forgotten', async () => {
  const { id, key, guests } = await event(3);
  await open('host', id, key, 'h1');
  for (const [i, g] of guests.entries()) await open('guest', id, g.token, 'g' + i);
  await ddb.send(new PutCommand({ TableName: TABLE, Item: { pk: livePk(id), sk: 'expired', role: 'host', ttl: 1 } }));
  const sent = fakeSockets(['g2']), sk = shard(guests[0].id);

  assert.deepEqual(await fanout({ Records: [record('E#' + id, sk), record('E#' + id, sk)] }), { batchItemFailures: [] });
  const sameShard = guests.map((g, i) => ['g' + i, shard(g.id)]).filter(([, s]) => s === sk).map(([c]) => c).filter(c => c !== 'g2');
  assert.deepEqual(sent.map(([c]) => c).sort(), ['h1', ...sameShard].sort());
  assert.ok(sent.every(([, m]) => m.type === 'book'));

  sent.length = 0;
  await fanout({ source: 'nimantran.radar', 'detail-type': 'radar.planb', time: 't', detail: { eventId: id, guestIds: [guests[0].id], simulated: true } });
  assert.deepEqual(sent, [['h1', { type: 'event', kind: 'radar.planb', source: 'nimantran.radar', at: 't', detail: { guestIds: [guests[0].id], simulated: true } }]]);

  sent.length = 0;
  await fanout({ Records: [record('E#' + id, 'META')] });
  assert.deepEqual(sent.map(([c]) => c).sort(), ['g0', 'g1', 'h1']);
  assert.deepEqual((await connections(id)).map(c => c.connectionId).sort(), ['g0', 'g1', 'h1']);
});

test('Lambda passes a callback as the third argument; the connection still gets a real expiry time', async () => {
  const { id, key } = await event(1), before = Math.floor(Date.now() / 1000), callback = () => {};
  const r = await connect({ headers: { 'sec-websocket-protocol': `${PROTOCOL},host.${id}.${key}` }, requestContext: { connectionId: 'conn-callback' } }, {}, callback);
  assert.equal(r.statusCode, 200);
  const { Item } = await store.ddb.send(new GetCommand({ TableName: store.TABLE, Key: { pk: livePk(id), sk: 'conn-callback' } }));
  assert.ok(Number.isInteger(Item.ttl) && Item.ttl >= before + CONNECTION_SECONDS, String(Item.ttl));
});
