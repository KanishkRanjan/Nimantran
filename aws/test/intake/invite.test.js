import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CARDS, card, output, fakeWorld, FakePlaces } from './fakes.js';

Object.assign(process.env, { INTAKE_BUCKET: 'cards-bucket', INTAKE_PROJECT_ARN: 'arn:aws:bedrock:us-east-1:111111111111:data-automation-project/invite', INTAKE_PROFILE_ARN: 'arn:aws:bedrock:us-east-1:111111111111:data-automation-profile/us.data-automation-v1' });
const { io, readInvite, toCalendar, storeInvite, mapInvite, locate, expiry, MAX_BYTES, MAX_POLLS, LOW_CONFIDENCE } = await import('../../src/intake/invite.js');

const file = (name, travellerId = 'traveller-1') => ({ travellerId, docId: name, type: CARDS[name] });
const read = async (name, more) => { const world = fakeWorld(io, more); return { world, invite: await readInvite(file(name)) }; };
const fieldsOf = o => [o.event, o.venue, ...o.sessions.flatMap(s => [s.name, s.start, s.end, s.venue])];
const BLUEPRINT = JSON.parse(readFileSync(join(import.meta.dirname, '../../src/intake/blueprint.json'), 'utf8'));

test('every field of each sample card is mapped with the confidence Data Automation gave it', async () => {
  for (const name of Object.keys(CARDS)) {
    const { invite } = await read(name), raw = output(name), scores = raw.explainability_info[0];
    assert.equal(invite.event.value, raw.inference_result.event); assert.equal(invite.event.confidence, scores.event.confidence);
    assert.equal(invite.venue.value, raw.inference_result.venue); assert.equal(invite.venue.confidence, scores.venue.confidence);
    assert.equal(invite.sessions.length, raw.inference_result.sessions.length, name);
    invite.sessions.forEach((s, i) => { for (const k of ['name', 'start', 'end', 'venue']) { assert.equal(s[k].value, raw.inference_result.sessions[i][k] || null, `${name} ${i} ${k}`); assert.equal(s[k].confidence, scores.sessions[i][k].confidence, `${name} ${i} ${k}`); } });
    for (const f of fieldsOf(invite)) assert.deepEqual(Object.keys(f).filter(k => k !== 'place').sort(), ['confidence', 'low', 'value']);
    assert.equal(invite.docId, name); assert.equal(invite.blueprint.confidence, 1);
  }
});

test('a low-confidence field is flagged for review and kept, not dropped', async () => {
  const { invite } = await read('hindi');
  assert.deepEqual(invite.sessions[1].start, { value: '2027-01-03T17:00', confidence: 0.62, low: true });
  assert.deepEqual(invite.review, ['sessions.1.start']);
  const mixed = (await read('mixed')).invite;
  assert.equal(mixed.sessions[0].venue.value, 'B-12, Shanti Nagar, Lucknow'); assert.equal(mixed.sessions[0].venue.low, true);
  assert.deepEqual(mixed.review, ['sessions.0.venue']);
  assert.deepEqual((await read('english')).invite.review, []);
});

test('three sample cards become calendar entries with a confidence for each field', async () => {
  const entries = {};
  for (const name of Object.keys(CARDS)) entries[name] = toCalendar((await read(name)).invite);
  assert.deepEqual(entries.english.map(e => [e.title, e.start, e.end]), [['Haldi', '2026-12-26T10:00', '2026-12-26T13:00'], ['Sangeet', '2026-12-26T19:00', null], ['Wedding Ceremony', '2026-12-27T18:00', '2026-12-27T23:00']]);
  assert.deepEqual(entries.hindi.map(e => [e.title, e.start, e.review]), [['हल्दी', '2027-01-03T11:00', false], ['मेहंदी', '2027-01-03T17:00', true], ['पाणिग्रहण', '2027-01-04T20:00', false]]);
  assert.deepEqual(entries.mixed.map(e => e.venue), ['B-12, Shanti Nagar, Lucknow', 'Rangoli Banquet, Gomti Nagar, Lucknow']);
  for (const list of Object.values(entries)) for (const e of list) for (const k of ['title', 'start', 'end', 'venue']) assert.equal(typeof e.confidence[k], 'number', k);
  assert.deepEqual(entries.english[2].confidence, { title: 0.98, start: 0.96, end: 0.91, venue: 0.97 });
});

test('every venue is put on the map, each place looked up once, and a session without a place uses the main venue', async () => {
  const { invite, world } = await read('english');
  assert.deepEqual(invite.venue.place, { lon: 73.6833, lat: 24.6, label: 'Neelkamal Lawns, Fatehpura Road, Udaipur 313001, India', placeId: 'place-udaipur-1' });
  assert.equal(world.places.asked.length, 1);
  assert.deepEqual(toCalendar(invite).map(e => e.place.placeId), ['place-udaipur-1', 'place-udaipur-1', 'place-udaipur-1']);
  const mixed = await read('mixed');
  assert.equal(mixed.invite.sessions[0].venue.place, null); assert.equal(mixed.invite.sessions[1].venue.place, null);
  assert.equal(toCalendar(mixed.invite)[1].place.placeId, 'place-lucknow-1');
  assert.equal(mixed.world.places.asked.length, 2);
});

test('place search is biased to India, asks for results we may store, and finds nothing for an empty venue', async () => {
  io.places = new FakePlaces();
  assert.equal(await locate(''), null); assert.equal(io.places.asked.length, 0);
  assert.equal(await locate('Nowhere Hall'), null);
  assert.deepEqual(io.places.asked[0], { QueryText: 'Nowhere Hall', BiasPosition: [78.9629, 20.5937], MaxResults: 1, Language: 'en', IntendedUse: 'Storage' });
  await locate('Somewhere', { near: [-0.12, 51.5] }); assert.deepEqual(io.places.asked[1].BiasPosition, [-0.12, 51.5]);
});

test('a missing value or score is low with confidence 0, and an end or session venue may be empty', () => {
  const invite = mapInvite({ inference_result: { event: '', venue: 'Hall', sessions: [{ name: 'Lunch', start: '2027-02-01T13:00', end: '', venue: '' }] }, explainability_info: [{ venue: { confidence: 0.9 }, sessions: [{ name: { confidence: 0.9 }, start: {}, end: { confidence: 0.5 }, venue: {} }] }] });
  assert.deepEqual(invite.event, { value: null, confidence: 0, low: true });
  assert.deepEqual(invite.sessions[0].start, { value: '2027-02-01T13:00', confidence: 0, low: true });
  assert.deepEqual(invite.sessions[0].end, { value: null, confidence: 0.5, low: false });
  assert.equal(invite.sessions[0].venue.low, false);
  assert.deepEqual(invite.review, ['event', 'sessions.0.start']);
  assert.deepEqual(mapInvite({}).sessions, []);
});

test('a date that is not a date is kept but flagged, whatever its confidence', () => {
  const invite = mapInvite({ inference_result: { event: 'E', venue: 'V', sessions: [{ name: 'S', start: 'third of January', end: '2027-01-03' }] }, explainability_info: [{ event: { confidence: 1 }, venue: { confidence: 1 }, sessions: [{ name: { confidence: 1 }, start: { confidence: 0.99 }, end: { confidence: 0.99 } }] }] });
  assert.deepEqual(invite.sessions[0].start, { value: 'third of January', confidence: 0.99, low: true });
  assert.equal(invite.sessions[0].end.low, false); assert.deepEqual(invite.review, ['sessions.0.start']);
  assert.equal(LOW_CONFIDENCE, 0.7);
});

test('Data Automation runs on the card in the traveller’s folder, with the project, the profile and the card id as client token', async () => {
  const { world } = await read('english');
  assert.deepEqual(world.bda.invoked[0], {
    clientToken: 'english', inputConfiguration: { s3Uri: 's3://cards-bucket/cards/traveller-1/english.pdf' }, outputConfiguration: { s3Uri: 's3://cards-bucket/bda/traveller-1/english/' },
    dataAutomationConfiguration: { dataAutomationProjectArn: process.env.INTAKE_PROJECT_ARN, stage: 'LIVE' }, dataAutomationProfileArn: process.env.INTAKE_PROFILE_ARN
  });
  await readInvite(file('english')); assert.equal(world.bda.jobs.size, 1);
});

test('a file that is not an invite, a failed job and a job that never ends are each refused by name', async () => {
  fakeWorld(io, { match: false }); await assert.rejects(readInvite(file('english')), { name: 'NotAnInvite' });
  fakeWorld(io, { status: 'ClientError' }); await assert.rejects(readInvite(file('english')), { name: 'ReadFailed', message: /ValidationException/ });
  fakeWorld(io, { polls: MAX_POLLS + 1 }); await assert.rejects(readInvite(file('english')), { name: 'ReadTimedOut' });
});

test('ids and file types are checked before anything reaches AWS', async () => {
  const world = fakeWorld(io);
  await assert.rejects(readInvite({ ...file('english'), travellerId: '../other' }), { name: 'BadInput' });
  await assert.rejects(readInvite({ ...file('english'), docId: 'a/b' }), { name: 'BadInput' });
  await assert.rejects(readInvite({ ...file('english'), type: 'text/html' }), { name: 'BadInput', message: /PDF, JPEG or PNG/ });
  assert.equal(world.bda.invoked.length, 0);
});

test('a forwarded card is stored under its traveller, and an empty, oversized or unknown file is refused', async () => {
  const world = fakeWorld(io);
  const stored = await storeInvite({ travellerId: 'traveller-2', type: 'image/png', body: card('hindi') });
  assert.match(stored.key, /^cards\/traveller-2\/[0-9a-f-]{36}\.png$/); assert.equal(stored.key, `cards/traveller-2/${stored.docId}.png`);
  assert.ok(world.s3.objects.get('cards-bucket/' + stored.key).equals(card('hindi')));
  world.bda.outputs[stored.docId] = output('hindi');
  assert.equal((await readInvite(stored)).event.value, output('hindi').inference_result.event);
  await assert.rejects(storeInvite({ travellerId: 'traveller-2', type: 'image/png', body: Buffer.alloc(0) }), { message: /empty/ });
  await assert.rejects(storeInvite({ travellerId: 'traveller-2', type: 'image/png', body: Buffer.alloc(MAX_BYTES + 1) }), { message: /10 MB/ });
  await assert.rejects(storeInvite({ travellerId: 'traveller-2', type: 'image/gif', body: Buffer.alloc(1) }), { name: 'BadInput' });
});

test('a card is kept until 7 days after its last session, or 90 days when it has no date', async () => {
  const { invite } = await read('english'), now = Date.parse('2026-12-18T00:00Z');
  assert.equal(expiry(invite, now), Date.parse('2026-12-27T23:00Z') / 1000 + 7 * 86400);
  assert.equal(expiry({ sessions: [{ start: { value: '2027-01-02' }, end: { value: null } }] }, now), Date.parse('2027-01-02T23:59Z') / 1000 + 7 * 86400);
  assert.equal(expiry({ sessions: [] }, now), now / 1000 + 90 * 86400);
});

test('the blueprint asks for exactly the fields the mapper reads', () => {
  assert.deepEqual(Object.keys(BLUEPRINT.properties).sort(), ['event', 'sessions', 'venue']);
  assert.deepEqual(Object.keys(BLUEPRINT.definitions.Session.properties).sort(), ['end', 'name', 'start', 'venue']);
  for (const f of [BLUEPRINT.properties.event, BLUEPRINT.properties.venue, ...Object.values(BLUEPRINT.definitions.Session.properties)]) { assert.ok(['explicit', 'inferred'].includes(f.inferenceType)); assert.ok(f.instruction.length > 20); }
});
