import { test, after, beforeEach, mock } from 'node:test'; import assert from 'node:assert/strict';
import { DeleteTableCommand } from '@aws-sdk/client-dynamodb'; import { ScanCommand } from '@aws-sdk/lib-dynamodb';
import { store, details, trip } from '../core/setup.js';
import { deps, HANDOVER, SAY as ANSWER_SAY } from '../../src/helpline/answer.js';
import { deps as factDeps } from '../../src/helpline/facts.js';
import { deps as waDeps, SAY, handler as whatsapp, messagesOf, guestCode, whatsappFor, senderKey, META_API_VERSION, MESSAGES_PER_MINUTE } from '../../src/helpline/whatsapp.js';
import { handler } from '../../src/helpline/handler.js';

const { createBook, change, read, ddb, TABLE } = store;
after(() => ddb.send(new DeleteTableCommand({ TableName: TABLE })));

const FROM = '15550001111', PHONE_ID = 'phone-number-id-' + '0'.repeat(32), NUMBER = '15550009999';
let sent, events, model, sendFails;
beforeEach(() => {
  sent = []; events = []; sendFails = 0;
  model = question => /dinner/i.test(question) ? 'Dinner is served from 8 pm on the lawn.' : HANDOVER;
  Object.assign(deps, {
    model: () => ({ send: async c => c.constructor.name === 'ConverseCommand' ? { output: { message: { content: [{ text: model(c.input.messages[0].content[0].text.split('\n\nQUESTION:\n')[1]) }] } } } : { action: 'NONE', assessments: [] } }),
    kb: () => ({ send: async () => ({ retrievalResults: [{ content: { text: 'Dinner is served from 8 pm on the lawn.' } }] }) }),
    bus: () => ({ send: async c => { events.push(c.input.Entries[0]); return { FailedEntryCount: 0 }; } }),
    modelId: () => 'm', knowledgeBase: () => 'KB1', guardrail: () => ({ id: 'GR1', version: '1' }), catchUp: async () => 'done',
  });
  Object.assign(factDeps, { s3: () => ({ send: async () => ({}) }), agent: () => ({ send: async () => ({}) }) });
  Object.assign(waDeps, {
    social: () => ({ send: async c => { if (sendFails > 0) { sendFails--; throw Object.assign(new Error('x'), { name: 'ThrottledRequestException' }); } sent.push({ ...c.input, message: JSON.parse(new TextDecoder().decode(c.input.message)) }); return { messageId: 'm' }; } }),
    phoneId: () => PHONE_ID, number: () => NUMBER,
  });
});

let messageNo = 0;
const inbound = (body, { from = FROM, type = 'text', id = 'wamid.' + ++messageNo } = {}) => ({ Records: [{ Sns: { Message: JSON.stringify({
  context: { MetaPhoneNumberIds: [{ metaPhoneNumberId: '1', arn: 'arn' }] }, aws_account_id: '111111111111', messageId: 'x',
  whatsAppWebhookEntry: JSON.stringify({ id: '1', changes: [{ field: 'messages', value: { messaging_product: 'whatsapp', metadata: { phone_number_id: '1' }, contacts: [{ wa_id: from }],
    messages: [{ from, id, timestamp: '1', type, ...(type === 'text' ? { text: { body } } : { image: { id: '1' } }) }] } }] }),
}) } }] });
const reply = async (body, more) => { const before = sent.length; await whatsapp(inbound(body, more)); return sent.slice(before).map(s => s.message.text.body).join('\n---\n'); };

async function event(more = {}) {
  const { id, key } = await createBook(details({ hosts: [{ name: 'Sharma family', phone: '15550002222' }], ...more }));
  await change(id, b => b.act('guests.add', { guests: [{ name: 'Nani ji', size: 2, rsvp: 'yes', trip }, { name: 'Bose family', size: 3, rsvp: 'no' }] }));
  const guests = await read(id, b => b.guests());
  return { id, key, nani: guests.find(g => g.name === 'Nani ji'), bose: guests.find(g => g.name === 'Bose family') };
}

test('the same question gets the same answer on the invitation page and on WhatsApp', async () => {
  const { id, nani } = await event(), code = await guestCode(id, nani.id);
  const web = await handler({ rawPath: `/api/g/${id}/helpline`, rawQueryString: '', headers: { authorization: 'Bearer ' + nani.token, 'content-type': 'application/json' }, body: JSON.stringify({ question: 'What time is dinner?' }), requestContext: { requestId: 'r', http: { method: 'POST', sourceIp: '10.1.1.1' } } });
  await reply(SAY.en.start(code));
  assert.equal(await reply('What time is dinner?'), JSON.parse(web.body).text);
  assert.deepEqual(sent.at(-1), { originationPhoneNumberId: PHONE_ID, metaApiVersion: META_API_VERSION, message: { messaging_product: 'whatsapp', recipient_type: 'individual', to: FROM, type: 'text', text: { preview_url: false, body: 'Dinner is served from 8 pm on the lawn.' } } });
});

test('the first message links the number to the guest by their code and opens with the AI greeting', async () => {
  const { id, nani } = await event(), code = await guestCode(id, nani.id);
  assert.equal(await reply(SAY.en.start(code), { from: '15550003333' }), ANSWER_SAY.en.greeting('Sharma family'));
  const both = await reply(`${SAY.en.start(code)}. When is dinner?`, { from: '15550004444' });
  assert.equal(both, `${ANSWER_SAY.en.greeting('Sharma family')}\n\nDinner is served from 8 pm on the lawn.`);
  assert.match(await reply(SAY.hi.start(code), { from: '15550005555' }), /AI हेल्पलाइन/);
  assert.equal(await guestCode(id, nani.id), code, 'one code per guest');
});

test('the sender’s number is never stored or logged, only its hash', async () => {
  const { id, nani } = await event(), code = await guestCode(id, nani.id), logs = mock.method(console, 'log', () => {}), errors = mock.method(console, 'error', () => {});
  try {
    await reply(SAY.en.start(code)); await reply('Can I bring my dog?'); model = () => { throw Object.assign(new Error(FROM), { name: 'ServiceUnavailableException' }); }; await reply('When is dinner?');
  } finally { logs.mock.restore(); errors.mock.restore(); }
  const items = (await ddb.send(new ScanCommand({ TableName: TABLE }))).Items;
  assert.ok(items.some(i => i.pk === senderKey(FROM)), 'the link is kept under the hash');
  assert.ok(!JSON.stringify(items).includes(FROM), 'no item holds the number');
  const printed = [...logs.mock.calls, ...errors.mock.calls].map(c => c.arguments.join(' ')).join('\n');
  assert.ok(printed.includes('"event":"whatsapp"')); assert.ok(!printed.includes(FROM) && !printed.includes('dog'), 'no log holds the number or the question');
});

test('unknown senders, wrong codes and pictures get a clear reply and no answer', async () => {
  await event();
  assert.equal(await reply('Is there parking?', { from: '15550006666' }), `${SAY.hi.unknown}\n\n${SAY.en.unknown}`);
  assert.equal(await reply('Namaste! My invitation code is zzzzzzzz', { from: '15550006666' }), `${SAY.hi.unknown}\n\n${SAY.en.unknown}`);
  assert.equal(await reply('', { from: '15550006666', type: 'image' }), `${SAY.hi.text}\n\n${SAY.en.text}`);
  assert.equal(events.length, 0);
});

test('a handover reaches the hosts as a WhatsApp question, and the guest gets the family’s number', async () => {
  const { id, nani } = await event(), code = await guestCode(id, nani.id);
  await reply(SAY.en.start(code), { from: '15550007777' });
  const said = await reply('Can I bring my dog?', { from: '15550007777' });
  assert.equal(said, `${ANSWER_SAY.en.handover}\n\n${SAY.en.ring('15550002222')}`);
  const [handover] = events; assert.equal(handover.DetailType, 'helpline.handover'); assert.equal(JSON.parse(handover.Detail).channel, 'whatsapp');
  assert.match(await reply('My husband collapsed', { from: '15550007777' }), /112/);
  assert.equal(events.at(-1).DetailType, 'helpline.emergency');
});

test('a guest who said no is told the helpline is for guests who are coming', async () => {
  const { id, bose } = await event(), code = await guestCode(id, bose.id);
  assert.equal(await reply(SAY.en.start(code), { from: '15550008888' }), SAY.en.declined);
  assert.equal((await whatsappFor(id, bose.id)).code, code);
});

test('a message delivered twice is answered once, and a failed send is retried', async () => {
  const { id, nani } = await event(), code = await guestCode(id, nani.id);
  await reply(SAY.en.start(code), { from: '15550001212' });
  await reply('When is dinner?', { from: '15550001212', id: 'wamid.twice' }); await reply('When is dinner?', { from: '15550001212', id: 'wamid.twice' });
  assert.equal(sent.filter(s => s.message.text.body.includes('8 pm')).length, 1);
  sendFails = 1;
  await assert.rejects(whatsapp(inbound('When is dinner?', { from: '15550001212', id: 'wamid.retry' })), { name: 'ThrottledRequestException' });
  await whatsapp(inbound('When is dinner?', { from: '15550001212', id: 'wamid.retry' }));
  assert.equal(sent.filter(s => s.message.text.body.includes('8 pm')).length, 2, 'the retry sends the reply');
});

test('one sender is limited to a few messages a minute', async () => {
  const { id, nani } = await event(), code = await guestCode(id, nani.id);
  let last; for (let i = 0; i <= MESSAGES_PER_MINUTE; i++) last = await reply(i ? 'When is dinner?' : SAY.en.start(code), { from: '15550001313' });
  assert.equal(last, `${SAY.hi.busy}\n\n${SAY.en.busy}`);
});

test('the guest page gets the WhatsApp number and its code, only when WhatsApp is set up', async () => {
  const { id, nani } = await event();
  const get = async () => JSON.parse((await handler({ rawPath: `/api/g/${id}/helpline`, rawQueryString: 'lang=hi', headers: { authorization: 'Bearer ' + nani.token }, requestContext: { requestId: 'r', http: { method: 'GET', sourceIp: '10.2.2.2' } } })).body);
  const { whatsapp: w } = await get();
  assert.deepEqual(w, { number: NUMBER, code: await guestCode(id, nani.id), text: SAY.hi.start(w.code) });
  waDeps.number = () => undefined;
  assert.equal((await get()).whatsapp, null);
});

test('only message changes are read from the webhook entry', () => {
  const status = JSON.stringify({ whatsAppWebhookEntry: JSON.stringify({ changes: [{ field: 'messages', value: { statuses: [{ id: 'a', status: 'read' }] } }] }) });
  assert.deepEqual(messagesOf(status), []);
  assert.equal(messagesOf(inbound('hi').Records[0].Sns.Message)[0].text.body, 'hi');
});
