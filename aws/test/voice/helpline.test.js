import { test, after, beforeEach } from 'node:test'; import assert from 'node:assert/strict';
import { DeleteTableCommand } from '@aws-sdk/client-dynamodb'; import { PutCommand, GetCommand } from '@aws-sdk/lib-dynamodb';
import { store, details, trip } from '../core/setup.js';
import { answer, greeting, deps, liveFacts, asksAboutOthers, isEmergency, langOf, SAY, SOURCE, HANDOVER, PASSAGES } from '../../src/helpline/answer.js';
import { deps as factDeps, putFact, removeFact, listFacts, sync, catchUp, objectKey, MAX_FACTS } from '../../src/helpline/facts.js';
import { handler, ASKS_PER_MINUTE } from '../../src/helpline/handler.js';
import { listAsks } from '../../src/helpline/asks.js';

const { createBook, change, read, ddb, TABLE } = store;
after(() => ddb.send(new DeleteTableCommand({ TableName: TABLE })));

const GATE = { id: 'gate-2', kind: 'gate', name: { en: 'Gate 2' }, lat: 24.6, lng: 73.7, main: true, stepFree: true, note: { en: 'Ramp on the left of the gate.' } };
const LOT = { id: 'lot-b', kind: 'lot', name: { en: 'Lot B' }, lat: 24.6, lng: 73.7, gate: 'gate-2', stepFree: true };
const TEMPLE = { id: 'temple', kind: 'landmark', name: { en: 'Hanuman temple' }, lat: 24.6, lng: 73.7 };
const DINNER = 'Topic: food\nDinner is served from 8 pm on the lawn.';

let calls, kbFor, model, verdict;
beforeEach(() => {
  calls = []; kbFor = () => []; verdict = { action: 'NONE', assessments: [{ contextualGroundingPolicy: { filters: [{ type: 'GROUNDING', score: 0.93, threshold: 0.75, action: 'NONE' }, { type: 'RELEVANCE', score: 0.88, threshold: 0.5, action: 'NONE' }] } }] };
  model = () => HANDOVER;
  const record = c => { calls.push({ type: c.constructor.name, input: c.input }); };
  Object.assign(deps, {
    model: () => ({ send: async c => { record(c); if (c.constructor.name === 'ConverseCommand') { const [facts, question] = c.input.messages[0].content[0].text.split('\n\nQUESTION:\n'); return { output: { message: { content: [{ text: model(question, facts.slice('FACTS:\n'.length)) }] } } }; } return verdict; } }),
    kb: () => ({ send: async c => { record(c); return { retrievalResults: kbFor(c.input).map(text => ({ content: { text } })) }; } }),
    bus: () => ({ send: async c => { record(c); return { FailedEntryCount: 0 }; } }),
    modelId: () => 'global.amazon.nova-2-lite-v1:0', knowledgeBase: () => 'KB1', guardrail: () => ({ id: 'GR1', version: '1' }), catchUp: async () => 'done', status: { act: () => null, simulated: () => false },
  });
  Object.assign(factDeps, { s3: () => ({ send: async c => { record(c); return {}; } }), agent: () => ({ send: async c => { record(c); return {}; } }), bucket: () => 'facts-bucket', knowledgeBase: () => 'KB1', dataSource: () => 'DS1' });
});
const of = type => calls.filter(c => c.type === type).map(c => c.input);
const told = kind => of('PutEventsCommand').map(i => i.Entries[0]).filter(e => e.DetailType === kind).map(e => ({ source: e.Source, ...JSON.parse(e.Detail) }));

async function event(places = [GATE, LOT, TEMPLE]) {
  const { id, key } = await createBook(details({ hosts: [{ name: 'Sharma family', phone: '' }] }));
  await change(id, b => b.act('guests.add', { guests: [
    { name: 'Nani ji and Nana ji', size: 2, rsvp: 'yes', elder: true, trip },
    { name: 'Gupta family', size: 4, rsvp: 'yes', trip },
    { name: 'Rohan Mehta', size: 1, rsvp: 'yes', trip },
    { name: 'Bose family', size: 3, rsvp: 'no' }] }));
  const guests = await read(id, b => b.guests()), by = name => guests.find(g => g.name.startsWith(name));
  await change(id, b => b.act('guest.arrived', { id: by('Gupta').id }));
  const ttl = (await ddb.send(new GetCommand({ TableName: TABLE, Key: { pk: 'E#' + id, sk: 'META' } }))).Item.ttl;
  for (const place of places) await ddb.send(new PutCommand({ TableName: TABLE, Item: { pk: 'E#' + id, sk: 'PLACE#' + place.id, place, ttl } }));
  kbFor = input => input.retrievalConfiguration.vectorSearchConfiguration.filter.equals.value === id ? [DINNER] : [];
  return { id, key, by };
}
const ask = (id, guestId, question, more = {}) => answer({ eventId: id, guestId, channel: 'web', question, ...more });

test('the four demo questions are answered from the event’s own data and checked by Guardrails', async () => {
  const { id, by } = await event(), nani = by('Nani').id, seen = {};
  model = (question, facts) => {
    seen[question] = facts;
    if (/busy/.test(question)) return 'It’s quiet so far: 4 of the 7 guests have reached.';
    if (/parking/.test(question)) return 'Yes, park in Lot B and walk to Gate 2 on a step-free path.';
    if (/Station Road/.test(question)) return 'Go to Gate 2, the main gate. There is a ramp on the left.';
    if (/dinner/.test(question)) return 'Dinner is served from 8 pm on the lawn.';
    return HANDOVER;
  };
  for (const [question, source] of [
    ['Is it busy right now?', 'Right now 4 of the 7 guests expected have reached the venue'],
    ['Is there parking?', 'Lot B is a parking lot. From it, walk to Gate 2 on a step-free path.'],
    ['I’m on Station Road, where do I go?', 'Gate 2 is an entry gate, the main one, with no steps (step-free). Ramp on the left of the gate.'],
    ['What time is dinner?', 'Dinner is served from 8 pm on the lawn.'],
  ]) {
    const r = await ask(id, nani, question);
    assert.equal(r.grounded, true, question); assert.equal(r.handover, false, question);
    assert.ok(seen[question].includes(source), `${question} is answered from: ${source}`);
  }
  const checks = of('ApplyGuardrailCommand');
  assert.equal(checks.length, 4, 'every answer goes through Guardrails');
  assert.deepEqual(checks[3].content.map(c => c.text.qualifiers[0]), ['grounding_source', 'query', 'guard_content']);
  assert.equal(checks[3].guardrailIdentifier, 'GR1'); assert.equal(checks[3].source, 'OUTPUT');
  assert.ok(of('RetrieveCommand').every(r => r.retrievalConfiguration.vectorSearchConfiguration.filter.equals.value === id && r.retrievalConfiguration.vectorSearchConfiguration.numberOfResults === PASSAGES), 'retrieval is always limited to this event');
  assert.equal(told('helpline.handover').length, 0);
});

test('a question the facts don’t answer goes to the hosts', async () => {
  const { id, by } = await event(), rohan = by('Rohan').id;
  const r = await ask(id, rohan, 'Can I bring my dog?');
  assert.deepEqual(r, { text: SAY.en.handover, grounded: false, handover: true });
  const [sent] = told('helpline.handover'), [kept] = await listAsks(id);
  assert.deepEqual(sent, { source: SOURCE, eventId: id, guestId: rohan, channel: 'web', reason: 'not-in-facts', askId: kept.id });
  assert.ok(!JSON.stringify(sent).includes('dog'), 'the event carries ids only, never the guest’s words');
  assert.deepEqual({ ...kept, at: 0 }, { id: kept.id, guestId: rohan, channel: 'web', reason: 'not-in-facts', question: 'Can I bring my dog?', at: 0 });
  assert.equal(of('ApplyGuardrailCommand').length, 0);
});

test('an answer Guardrails can’t ground goes to the hosts instead of the guest', async () => {
  const { id, by } = await event();
  model = () => 'The buffet has a vegan counter and a chocolate fountain.';
  verdict = { action: 'GUARDRAIL_INTERVENED', assessments: [{ contextualGroundingPolicy: { filters: [{ type: 'GROUNDING', score: 0.12, threshold: 0.75, action: 'BLOCKED' }] } }] };
  const r = await ask(id, by('Rohan').id, 'Is there vegan food?');
  assert.equal(r.handover, true); assert.equal(r.grounded, false); assert.equal(r.text, SAY.en.handover);
  assert.ok(!r.text.includes('fountain'), 'the ungrounded answer never reaches the guest');
  assert.equal(told('helpline.handover')[0].reason, 'guardrail');
});

test('a question about another guest is handed over before any model sees it', async () => {
  const { id, by } = await event();
  for (const q of ['Which room is the Gupta family in?', 'Has Rohan reached yet?', 'बोस परिवार कहाँ है? Bose family room?']) {
    const r = await ask(id, by('Nani').id, q);
    assert.equal(r.handover, true, q);
  }
  assert.equal(of('ConverseCommand').length + of('RetrieveCommand').length, 0);
  assert.ok(told('helpline.handover').every(e => e.reason === 'other-guest'));
  model = () => 'Your table is 7.';
  assert.equal((await ask(id, by('Gupta').id, 'Gupta family here, which is our table?')).handover, false, 'your own name is fine');
  assert.equal((await ask(id, by('Rohan').id, 'Where do the Sharma family want us?')).handover, false, 'the hosts’ name is fine');
});

test('an emergency gets 112 and alerts the hosts at once, in the caller’s language', async () => {
  const { id, by } = await event(), nani = by('Nani').id;
  const r = await ask(id, nani, 'My husband collapsed near gate 2');
  assert.deepEqual(r, { text: SAY.en.emergency, grounded: true, handover: true, emergency: true });
  assert.match(r.text, /112/);
  const [kept] = await listAsks(id);
  assert.deepEqual(told('helpline.emergency'), [{ source: SOURCE, eventId: id, guestId: nani, channel: 'web', askId: kept.id }]);
  assert.equal(kept.emergency, true); assert.equal(kept.question, 'My husband collapsed near gate 2');
  assert.equal(of('ConverseCommand').length, 0, 'no model call stands between the guest and 112');
  assert.equal((await ask(id, nani, 'नाना जी बेहोश हो गए हैं')).text, SAY.hi.emergency);
  calls = [];
  assert.equal((await answer({ eventId: id, channel: 'host', question: 'Call an ambulance' })).emergency, true);
  assert.equal((await answer({ eventId: id, channel: 'host', question: 'Can I bring my dog?' })).handover, true);
  assert.equal(of('PutEventsCommand').length, 0, 'a host trying the helpline alerts nobody');
  assert.equal((await listAsks(id)).length, 2, 'and leaves no question behind');
});

test('the reply comes in the language of the question', async () => {
  const { id, by } = await event();
  assert.equal((await ask(id, by('Nani').id, 'क्या कुत्ता ला सकते हैं?')).text, SAY.hi.handover);
  assert.equal((await ask(id, by('Nani').id, 'Can I bring my dog?', { lang: 'hi' })).text, SAY.hi.handover, 'English words, Hindi page');
  assert.equal(langOf('Parking kahan hai?'), 'en'); assert.equal(langOf('पार्किंग कहाँ है'), 'hi');
});

test('the caller’s own table and room are facts, nobody else’s', async () => {
  const { id, by } = await event(), gupta = by('Gupta').id, nani = by('Nani').id;
  for (const [guestId, table, room] of [[gupta, '7', '204'], [nani, '3', '101']]) await ddb.send(new PutCommand({ TableName: TABLE, Item: { pk: 'E#' + id, sk: 'ARRIVE#' + guestId, table, room } }));
  let facts; model = (q, f) => { facts = f; return 'Your room is 101.'; };
  await ask(id, nani, 'Which is my room?');
  assert.ok(facts.includes('The caller’s own room is 101.')); assert.ok(!facts.includes('204') && !facts.includes(gupta));
});

test('a refused or failed check is an error, never a guess', async () => {
  const { id, by } = await event();
  model = () => 'Fine.';
  deps.model = () => ({ send: async c => { if (c.constructor.name === 'ApplyGuardrailCommand') throw Object.assign(new Error('x'), { name: 'ThrottlingException' }); return { output: { message: { content: [{ text: 'Fine.' }] } } }; } });
  await assert.rejects(ask(id, by('Rohan').id, 'Is it busy?'), { name: 'ThrottlingException' });
  await assert.rejects(ask(id, by('Rohan').id, 'x'.repeat(501)), { status: 400 });
  await assert.rejects(answer({ eventId: id, channel: 'fax', question: 'hi' }), { status: 400 });
});

test('live facts say what is computed, and say when no parking is marked', () => {
  const now = Date.parse('2027-01-10T12:00:00+05:30');
  const lines = liveFacts({ meta: { venue: 'Hall', city: 'Udaipur', sessions: [{ name: 'Haldi', start: '2027-01-10T10:00', place: 'Lawn' }, { name: '', start: '2027-01-11T19:00', place: '' }] }, coming: 7, reached: 4, places: [GATE], now });
  assert.deepEqual(lines, [
    'The event is at Hall, Udaipur.',
    'Haldi starts on Sunday, 10 January at 10:00 am at Lawn.',
    'It starts on Monday, 11 January at 7:00 pm.',
    'Right now 4 of the 7 guests expected have reached the venue (counted by the hosts’ guest book at 12:00 pm).',
    'Gate 2 is an entry gate, the main one, with no steps (step-free). Ramp on the left of the gate.',
    'The hosts have not marked any parking lot.',
  ]);
});

test('names: whole name parts only, and the caller’s own and the hosts’ don’t count', () => {
  const others = ['Gupta family', 'Nani ji and Nana ji'];
  assert.equal(asksAboutOthers('Where is the Gupta family sitting?', others), true);
  assert.equal(asksAboutOthers('Where is the guptaji?', others), false);
  assert.equal(asksAboutOthers('Is the family dinner at 8?', others), false);
  assert.equal(asksAboutOthers('Nani here, where is my room?', others, ['Nani ji and Nana ji']), false);
  assert.equal(isEmergency('Are there fireworks?'), false); assert.equal(isEmergency('गेट 2 से आगे कहाँ जाएँ'), false); assert.equal(isEmergency('call an ambulance'), true);
});

test('the greeting says it is an AI answering for the hosts', async () => {
  const { id } = await event();
  assert.equal(await greeting(id), 'This is an AI helpline answering for Sharma family. Ask about the schedule, the venue, parking, food or your room.');
  assert.match(await greeting(id, 'hi'), /AI हेल्पलाइन/);
});

test('a host’s fact is written for the Knowledge Base with its event, and starts a sync', async () => {
  const { id } = await event();
  const fact = await putFact(id, { id: 'dinner', topic: 'food', en: ' Dinner is served from 8 pm on the lawn. ', hi: 'रात का खाना 8 बजे से लॉन में।' });
  assert.deepEqual(fact, { id: 'dinner', topic: 'food', en: 'Dinner is served from 8 pm on the lawn.', hi: 'रात का खाना 8 बजे से लॉन में।' });
  const [doc, meta] = of('PutObjectCommand');
  assert.deepEqual([doc.Bucket, doc.Key, doc.Body], ['facts-bucket', objectKey(id, 'dinner'), 'Topic: food\nDinner is served from 8 pm on the lawn.\nरात का खाना 8 बजे से लॉन में।']);
  assert.deepEqual(JSON.parse(meta.Body), { metadataAttributes: { eventId: id, topic: 'food' } }); assert.equal(meta.Key, objectKey(id, 'dinner') + '.metadata.json');
  assert.deepEqual(of('StartIngestionJobCommand'), [{ knowledgeBaseId: 'KB1', dataSourceId: 'DS1' }]);
  assert.deepEqual(await listFacts(id), [fact]);
  await removeFact(id, 'dinner');
  assert.deepEqual(of('DeleteObjectsCommand')[0].Delete.Objects, [{ Key: objectKey(id, 'dinner') }, { Key: objectKey(id, 'dinner') + '.metadata.json' }]);
  assert.deepEqual(await listFacts(id), []);
  await assert.rejects(putFact(id, { topic: 'gossip', en: 'x' }), { status: 400 });
  await assert.rejects(putFact(id, { topic: 'food' }), { status: 400 });
  await assert.rejects(putFact(id, { topic: 'food', en: 'x'.repeat(501) }), { status: 400 });
  await assert.rejects(putFact('abcdefghjkmn', { topic: 'food', en: 'x' }), { status: 404 });
  assert.equal(MAX_FACTS, 80);
});

test('a sync that is already running is remembered and started later', async () => {
  let busy = true;
  factDeps.agent = () => ({ send: async c => { calls.push({ type: c.constructor.name }); if (busy) throw Object.assign(new Error('busy'), { name: 'ConflictException' }); return {}; } });
  assert.equal(await sync(), 'pending');
  busy = false;
  assert.equal(await catchUp(), 'started');
  assert.equal(await catchUp(), 'done');
  factDeps.agent = () => ({ send: async () => { throw Object.assign(new Error('no'), { name: 'AccessDeniedException' }); } });
  await assert.rejects(sync(), { name: 'AccessDeniedException' });
});

test('the routes check the host key and the guest link, and are rate limited', async () => {
  const { id, key, by } = await event(), nani = by('Nani'), bose = by('Bose');
  const call = async (method, path, token, body, ip = '10.7.7.7') => { const r = await handler({ rawPath: path, rawQueryString: '', headers: { ...(token && { authorization: 'Bearer ' + token }), ...(body && { 'content-type': 'application/json' }) }, body: body && JSON.stringify(body), requestContext: { requestId: 'r', http: { method, sourceIp: ip } } }); return { status: r.statusCode, ...JSON.parse(r.body) }; };
  model = () => 'Dinner is at 8 pm.';
  assert.deepEqual(await call('POST', `/api/g/${id}/helpline`, nani.token, { question: 'When is dinner?' }), { status: 200, text: 'Dinner is at 8 pm.', grounded: true, handover: false });
  assert.equal((await call('POST', `/api/g/${id}/helpline`, bose.token, { question: 'When is dinner?' })).status, 409);
  assert.equal((await call('POST', `/api/g/${id}/helpline`, key, { question: 'When is dinner?' })).status, 404, 'a host key is not a guest link');
  assert.equal((await call('GET', `/api/e/${id}/helpline`, nani.token)).status, 404, 'a guest link is not a host key');
  assert.match((await call('GET', `/api/g/${id}/helpline`, nani.token)).greeting, /AI helpline answering for Sharma family/);
  const added = await call('POST', `/api/e/${id}/helpline`, key, { type: 'fact.put', data: { topic: 'parking', en: 'Valet at gate 1.' } });
  assert.equal(added.facts.length, 1); assert.ok(added.topics.includes('parking')); assert.deepEqual(added.asks, []);
  assert.equal((await call('POST', `/api/e/${id}/helpline`, key, { type: 'ask', data: { question: 'When is dinner?' } })).grounded, true);
  assert.equal(of('PutEventsCommand').length, 0, 'a grounded answer alerts nobody');
  assert.equal((await call('POST', `/api/e/${id}/helpline`, key, { type: 'nope' })).status, 400);
  model = () => HANDOVER; await call('POST', `/api/g/${id}/helpline`, nani.token, { question: 'Can I bring my dog?' }, '10.7.7.8');
  const open = await call('GET', `/api/e/${id}/helpline`, key, undefined, '10.7.7.9');
  assert.equal(open.asks.length, 1); assert.equal(open.asks[0].question, 'Can I bring my dog?');
  assert.deepEqual((await call('POST', `/api/e/${id}/helpline`, key, { type: 'ask.clear', data: { id: open.asks[0].id } }, '10.7.7.9')).asks, []);
  assert.equal((await call('POST', `/api/e/${id}/helpline`, key, { type: 'ask.clear', data: { id: '../x' } }, '10.7.7.9')).status, 400);
  assert.equal((await call('GET', `/api/e/${id}/nothing`, key)).status, 404);
  const ip = '10.8.8.8'; let last;
  for (let i = 0; i <= ASKS_PER_MINUTE; i++) last = await call('GET', `/api/g/${id}/helpline`, nani.token, undefined, ip);
  assert.equal(last.status, 429);
  deps.model = () => ({ send: async () => { throw Object.assign(new Error('secret detail'), { name: 'ServiceUnavailableException' }); } });
  const broken = await call('POST', `/api/g/${id}/helpline`, nani.token, { question: 'When is dinner?' }, '10.9.9.1');
  assert.equal(broken.status, 500); assert.ok(!broken.error.includes('secret'));
});

test('“is my train late?” adds the guest’s own public status to the facts, and only theirs', async () => {
  const { id, by } = await event(), nani = by('Nani').id, urls = [];
  deps.status = { act: () => async r => { urls.push(r.url); return { status: 'delayed', delayMinutes: 50 }; }, simulated: () => false };
  let seen;
  model = (question, facts) => { seen = facts; return 'Your flight is about 50 minutes late.'; };
  const r = await ask(id, nani, 'Is my flight late?');
  assert.equal(r.handover, false); assert.deepEqual(urls, ['https://www.flightaware.com/live/flight/ZZ101']);
  assert.match(seen, /The caller’s flight ZZ101 is delayed by about 50 minutes, read from a public page/);
  await ask(id, nani, 'Is there parking?'); assert.equal(urls.length, 1);
});

test('when the status reader is unavailable the helpline still answers from its facts', async () => {
  const { id, by } = await event();
  deps.status = { act: () => async () => { throw new Error('down'); }, simulated: () => false };
  let seen; model = (q, facts) => { seen = facts; return HANDOVER; };
  const r = await ask(id, by('Nani').id, 'Is my flight late?');
  assert.equal(r.handover, true); assert.ok(!/read from a public page/.test(seen));
});
