import { test } from 'node:test'; import assert from 'node:assert/strict';
import { replyHtml, factRow, askRow, whatsappLink, WORDS, EMERGENCY_NUMBER } from '../web/helpline.js';
import { headline } from '../web/live.js';

test('a grounded answer says it was checked against the family’s details', () => {
  const html = replyHtml({ text: 'Dinner is at 8 pm.', grounded: true, handover: false }, 'en', '919800000000');
  assert.match(html, /Dinner is at 8 pm\./); assert.match(html, new RegExp(WORDS.en.checked)); assert.ok(!html.includes('tel:'));
});

test('a handover tells the guest the family can see it, and offers to ring them', () => {
  const html = replyHtml({ text: 'I’m not sure.', grounded: false, handover: true }, 'hi', '919800000000');
  assert.match(html, new RegExp(WORDS.hi.handed)); assert.match(html, /href="tel:\+919800000000"/);
  assert.ok(!replyHtml({ text: 'x', handover: true }, 'en', '').includes('tel:'), 'no number, no ring button');
});

test('an emergency puts ringing 112 first', () => {
  const html = replyHtml({ text: 'Please ring 112 now.', handover: true, emergency: true }, 'en', '919800000000');
  assert.ok(html.indexOf(`href="tel:${EMERGENCY_NUMBER}"`) < html.indexOf('tel:+91'));
  assert.match(html, /class="said urgent"/);
});

test('what the model and the hosts wrote is escaped', () => {
  assert.ok(!replyHtml({ text: '<img src=x onerror=alert(1)>' }, 'en').includes('<img'));
  assert.ok(!factRow({ id: 'a', topic: 'food', en: '<b>x</b>', hi: '<i>y</i>' }).includes('<b>x'));
  assert.match(factRow({ id: 'dinner', topic: 'food', en: 'Dinner at 8.' }), /data-fact="dinner"/);
});

test('hosts hear about handovers and emergencies by name', () => {
  const guests = [{ id: 'g1', name: 'Nani ji' }];
  assert.equal(headline({ type: 'event', kind: 'helpline.handover', detail: { guestId: 'g1', askId: 'a' } }, guests), 'Nani ji asked the helpline something it couldn’t answer. Open Helpline to see it.');
  assert.equal(headline({ type: 'event', kind: 'helpline.emergency', detail: { guestId: 'g1' } }, guests), 'Emergency: Nani ji needs help now. They were told to ring 112. Ring them.');
  assert.match(headline({ type: 'event', kind: 'helpline.handover', detail: { guestId: null } }, guests), /^A guest asked/);
});

test('the hosts’ list names the guest, quotes the question escaped, and flags an emergency', () => {
  const row = askRow({ id: '1797000000000-abcdef', guestId: 'g1', reason: 'emergency', emergency: true, question: '<b>help</b>', at: 0 }, [{ id: 'g1', name: 'Nani ji' }]);
  assert.match(row, /class="urgent"/); assert.match(row, /Nani ji/); assert.match(row, /ring 112/); assert.ok(!row.includes('<b>help')); assert.match(row, /data-ask="1797000000000-abcdef"/);
  assert.match(askRow({ id: 'x', guestId: 'gone', reason: 'guardrail', question: 'q', at: 0 }), /A guest.*Guardrails/s);
});

test('the WhatsApp button opens a chat with the guest’s code already typed', () => {
  assert.equal(whatsappLink({ number: '15550009999', text: 'नमस्ते! मेरा निमंत्रण कोड abcd2345 है' }), 'https://wa.me/15550009999?text=' + encodeURIComponent('नमस्ते! मेरा निमंत्रण कोड abcd2345 है'));
  assert.match(askRow({ id: 'x', guestId: 'g', reason: 'not-in-facts', channel: 'whatsapp', question: 'q', at: 0 }), /on WhatsApp/);
});
