import { test, after } from 'node:test'; import assert from 'node:assert/strict';
import { DeleteTableCommand } from '@aws-sdk/client-dynamodb'; import { PutCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { store, ist, details, trip, KEY, route, people, dump } from './setup.js'; import { Problem, hash } from '../../../src/event.js';
const { read, change, createBook, removeBook, shard, ddb, TABLE } = store;
after(() => ddb.send(new DeleteTableCommand({ TableName: TABLE })));
const act = (id, type, d) => change(id, b => b.act(type, d)), status = n => e => e instanceof Problem && e.status === n;
const book = async (...guests) => { const { id } = await createBook(details()); if (guests.length) await act(id, 'guests.add', { guests }); return id; };
const draft = async (id, ...options) => { await act(id, 'replan.draft', { key: KEY, options }); return read(id, b => b.replans().find(r => r.status === 'draft').id); };
// Counts transactions, and can run something just before one is sent.
const spy = async (fn, before) => { const send = ddb.send, sent = []; ddb.send = async function (c, ...r) { if (c.constructor.name === 'TransactWriteCommand') { sent.push(c.input.TransactItems); await before?.(sent.length); } return send.call(this, c, ...r); }; try { await fn(); } finally { ddb.send = send; } return sent; };

test('800 full households are added and approved, each in one transaction', async () => {
  const id = await book(), long = 'क'.repeat(80), city = 'ख'.repeat(60);
  const added = await spy(() => act(id, 'guests.add', { guests: people(800, 1, { name: long, city, phone: '919876543210' }) })); assert.equal(added.length, 1); assert.equal(added[0].length, 33);
  const r = await draft(id, route(500), route(250, { number: '2' }));
  const sent = await spy(() => act(id, 'replan.approve', { id: r })); assert.equal(sent.length, 1); assert.ok(sent[0].length <= 100);
  const size = Buffer.byteLength(JSON.stringify(sent[0])); assert.ok(size < 4e6, size + ' bytes');
  const guests = await read(id, b => b.guests()); assert.equal(guests.length, 800); assert.equal(guests.filter(g => g.plan.option).length, 750); assert.equal(guests.filter(g => g.plan.state === 'help').length, 50);
  assert.equal((await dump(id)).find(i => i.sk === 'OUT#' + r).guestIds.length, 800);
  // Moving the date resets the erase date on everything at once.
  const moved = ist(200);
  await act(id, 'event.save', details({ start: moved })); const ttls = new Set((await dump(id)).filter(i => !i.sk.startsWith('OUT#')).map(i => i.ttl)); assert.equal(ttls.size, 1);
  assert.equal([...ttls][0], Date.parse(moved + ':00+05:30') / 1000 + 90 * 86400);
  await removeBook(id); assert.deepEqual(await dump(id), []);
});

test('a small change writes one shard and META, and no change writes nothing', async () => {
  const id = await book(...people(50)), g = await read(id, b => b.guests()[0]);
  const sent = await spy(() => act(id, 'guest.arrived', { id: g.id })); assert.deepEqual(sent[0].map(x => x.Put.Item.sk), ['META', shard(g.id)]);
  assert.equal((await spy(() => change(id, b => b.guests().length))).length, 0);
  await act(id, 'guest.remove', { id: g.id }); assert.equal(await read(id, b => b.guests().length), 49);
  await assert.rejects(change(id, b => { b.act('guests.add', { guests: people(1) }); throw new Error('stop'); }), /stop/); assert.equal(await read(id, b => b.guests().length), 49);
});

test('racing for the last seats never oversells', async () => {
  const id = await book(...people(12, 3)); const r = await draft(id, route(3)); await act(id, 'replan.approve', { id: r });
  const gs = await read(id, b => b.guests()), held = gs.find(g => g.plan.option); await change(id, b => b.guestAct(held.token, 'help'));
  const out = await Promise.allSettled(gs.filter(g => g !== held).map(g => act(id, 'plan.assign', { id: g.id, option: 'o1' })));
  assert.equal(out.filter(x => x.status === 'fulfilled').length, 1); assert.ok(out.filter(x => x.status === 'rejected').every(x => status(409)(x.reason)));
  assert.equal(await read(id, b => b.used(b.replan(r)).o1), 3);
});

test('a change that loses a race runs again on the new book', async () => {
  const id = await book(...people(2)), [a, b] = await read(id, x => x.guests()); let runs = 0;
  const sent = await spy(() => change(id, x => { runs++; x.act('guest.arrived', { id: a.id }); }), async n => { if (n === 1) await act(id, 'guest.arrived', { id: b.id }); });
  assert.equal(runs, 2); assert.equal(sent.length, 3); assert.ok(await read(id, x => x.guests().every(g => g.arrived)));
});

test('thirty guests replying together are all kept', async () => {
  const id = await book(...people(30)), gs = await read(id, b => b.guests());
  await Promise.all(gs.map(g => change(id, b => b.guestAct(g.token, 'rsvp', { rsvp: 'yes', size: 7, trip }))));
  assert.ok(await read(id, b => b.guests().every(g => g.size === 7))); assert.equal((await dump(id)).find(i => i.sk === 'META').v, 32);
});

test('readers never see half of a change', async () => {
  const id = await book(...people(60)), ids = await read(id, b => b.guests().map(g => g.id)); let done = false;
  const writer = (async () => { for (let i = 0; i < 15; i++) await change(id, b => ids.forEach(x => b.save({ ...b.guest(x), city: 'c' + i }))); done = true; })();
  while (!done) assert.equal(new Set(await read(id, b => b.guests().map(g => g.city))).size, 1); await writer;
});

test('the outbox is written once, with the approval', async () => {
  const id = await book(...people(3)), r = await draft(id, route(10)), outs = async () => (await dump(id)).filter(i => i.sk.startsWith('OUT#')); assert.equal((await outs()).length, 0);
  const sent = await spy(() => Promise.all(Array.from({ length: 8 }, () => act(id, 'replan.approve', { id: r })))); await act(id, 'replan.approve', { id: r });
  const [out, ...rest] = await outs(); assert.equal(rest.length, 0); const { pk, sk, ttl, guestIds, ...rest2 } = out; assert.ok(ttl); assert.equal(guestIds.length, 3); assert.deepEqual(rest2, { type: 'replan.approved', eventId: id, replanId: r });
  assert.ok(sent.every(t => t.some(x => x.Put?.Item.sk === 'R#' + r) === t.some(x => x.Put?.Item.sk === 'OUT#' + r)));
  assert.equal((await dump(id)).find(i => i.sk === 'META').v, 4); // created, guests, draft, one approval
  await act(id, 'guest.arrived', { id: guestIds[0] }); assert.equal((await outs()).length, 1);
});

test('replying again with the same journey keeps the plan, whatever order the database returns', async () => {
  const id = await book(...people(2)), r = await draft(id, route(10)), g = await read(id, b => b.guests()[0]);
  for (const i of await dump(id)) { // store every map backwards
    const flip = o => o && typeof o === 'object' && !Array.isArray(o) ? Object.fromEntries(Object.entries(o).reverse().map(([k, v]) => [k, flip(v)])) : o;
    await ddb.send(new PutCommand({ TableName: TABLE, Item: flip(i) }));
  }
  await act(id, 'replan.approve', { id: r }); await change(id, b => b.guestAct(g.token, 'rsvp', { rsvp: 'yes', size: 1, trip })); assert.equal(await read(id, b => b.guest(g.id).plan.option), 'o1');
});

test('delete beats a change that is already running', async () => {
  const id = await book(...people(40));
  await assert.rejects(spy(() => act(id, 'guests.add', { guests: people(40) }), n => n === 1 && removeBook(id)), status(404)); assert.deepEqual(await dump(id), []);
  for (let i = 0; i < 5; i++) { // and with real timing
    const x = await book(...people(20)), gs = await read(x, b => b.guests());
    const all = await Promise.allSettled([...gs.map(g => act(x, 'guest.arrived', { id: g.id })), removeBook(x), act(x, 'guests.add', { guests: people(20) })]);
    assert.equal(all[20].status, 'fulfilled'); assert.ok(all.every(a => a.status === 'fulfilled' || status(404)(a.reason)), JSON.stringify(all.filter(a => a.reason).map(a => a.reason.name + a.reason.message))); assert.deepEqual(await dump(x), []);
  }
});

test('delete takes outreach items too, can be repeated, and finishes after stopping halfway', async () => {
  const { id, key } = await createBook(details()), keyHash = await hash(key); await act(id, 'guests.add', { guests: people(3) }); const r = await draft(id, route(10)); await act(id, 'replan.approve', { id: r });
  for (let i = 0; i < 60; i++) await ddb.send(new PutCommand({ TableName: TABLE, Item: { pk: 'E#' + id, sk: `O#${r}#${i}`, state: 'queued' } }));
  assert.equal(await read(id, b => b.guests().length), 3);
  await assert.rejects(removeBook(id, { keyHash: 'wrong' }), status(404)); assert.equal(await read(id, b => b.guests().length), 3);
  await assert.rejects(removeBook(id, { keyHash, cleanup: () => { throw new Error('storage down'); } }), /storage down/); await assert.rejects(read(id, () => 1), status(404));
  assert.ok(!JSON.stringify(await dump(id)).includes('Test family')); // what's left holds no details
  await removeBook(id, { keyHash }); assert.deepEqual(await dump(id), []); await removeBook(id); await assert.rejects(removeBook(id, { keyHash }), status(404));
});

test('create never overwrites, and refuses bad details', async () => {
  const id = await book(...people(1)); await assert.rejects(createBook(details({ title: 'Other' }), { id }), status(409)); assert.equal(await read(id, b => b.meta.title), 'Test event');
  await assert.rejects(createBook(details({ start: '2020-01-01T10:00' })), status(400));
});

test('a book past its erase date no longer opens', async () => {
  const id = await book(); await ddb.send(new UpdateCommand({ TableName: TABLE, Key: { pk: 'E#' + id, sk: 'META' }, UpdateExpression: 'SET #t = :t', ExpressionAttributeNames: { '#t': 'ttl' }, ExpressionAttributeValues: { ':t': 1 } }));
  await assert.rejects(read(id, () => 1), status(404)); await assert.rejects(act(id, 'guests.add', { guests: people(1) }), status(404));
});

test('the erase date runs from the last session, not the first', async () => {
  const id = await book(...people(1)), last = ist(150);
  await act(id, 'event.save', details({ sessions: [{ type: 'arrival', start: ist(40) }, { type: 'closing', start: last }, { type: 'main', start: ist(72) }] }));
  const items = await dump(id); assert.ok(items.length > 1); for (const i of items) assert.equal(i.ttl, Date.parse(last + ':00+05:30') / 1000 + 90 * 86400, i.sk);
  assert.deepEqual(await read(id, b => b.meta.sessions.map(s => s.type)), ['arrival', 'main', 'closing']);
});
