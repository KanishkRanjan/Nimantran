import { createHash } from 'node:crypto';
import { GetCommand, PutCommand, DeleteCommand } from '@aws-sdk/lib-dynamodb';
import { SocialMessagingClient, SendWhatsAppMessageCommand } from '@aws-sdk/client-socialmessaging';
import { Problem, newId } from '../../../src/event.js';
import { read, ddb, TABLE } from '../store.js';
import { allowed } from '../api.js';
import { answer, greeting, langOf } from './answer.js';
import { eventTtl } from './facts.js';

export const META_API_VERSION = 'v20.0', CODE_LENGTH = 8, MESSAGES_PER_MINUTE = 6, SEEN_SECONDS = 2 * 86400, REPLY_MAX = 1000;
const CODE = new RegExp(`(?:code|कोड)(?:\\s+is)?[:\\s]+([a-z2-9]{${CODE_LENGTH}})(?![a-z2-9])`, 'i');

let client;
export const deps = {
  social: () => client ||= new SocialMessagingClient({}),
  phoneId: () => process.env.HELPLINE_WHATSAPP_PHONE,
  number: () => process.env.HELPLINE_WHATSAPP_NUMBER,
};

export const SAY = {
  en: {
    start: code => `Namaste! My invitation code is ${code}`,
    unknown: 'This is the AI helpline for event guests on Nimantran. To ask about your event, open your invitation link and tap “Ask on WhatsApp”.',
    text: 'I can read text messages only. Please type your question.',
    busy: 'That’s a lot of messages at once. Wait a minute and ask again.',
    broken: 'The helpline couldn’t answer just now. Please ring the family, or try again in a minute.',
    ring: phone => `You can ring the family on +${phone}.`,
    declined: 'The helpline is for guests who are coming. If your plans change, reply yes on your invitation.',
  },
  hi: {
    start: code => `नमस्ते! मेरा निमंत्रण कोड ${code} है`,
    unknown: 'यह Nimantran पर मेहमानों की AI हेल्पलाइन है। अपने कार्यक्रम के बारे में पूछने के लिए अपना निमंत्रण लिंक खोलें और “WhatsApp पर पूछें” दबाएँ।',
    text: 'मैं केवल लिखे हुए संदेश पढ़ सकती हूँ। कृपया अपना सवाल लिखें।',
    busy: 'एक साथ बहुत संदेश आ गए। एक मिनट रुककर फिर पूछें।',
    broken: 'हेल्पलाइन अभी जवाब नहीं दे पाई। कृपया परिवार को फ़ोन करें, या एक मिनट बाद फिर पूछें।',
    ring: phone => `आप परिवार को +${phone} पर फ़ोन कर सकते हैं।`,
    declined: 'हेल्पलाइन आने वाले मेहमानों के लिए है। अगर मन बदले, तो अपने निमंत्रण पर हाँ कहें।',
  },
};
const both = key => `${SAY.hi[key]}\n\n${SAY.en[key]}`;

export const senderKey = from => 'WA#' + createHash('sha256').update(String(from)).digest('hex');
const seenKey = id => ({ pk: 'WAMSG#' + createHash('sha256').update(String(id)).digest('hex').slice(0, 40), sk: 'SEEN' });

export async function guestCode(eventId, guestId) {
  const mine = { pk: 'E#' + eventId, sk: 'WACODE#' + guestId };
  const { Item } = await ddb.send(new GetCommand({ TableName: TABLE, Key: mine, ConsistentRead: true }));
  if (Item?.code) return Item.code;
  const code = newId(CODE_LENGTH), ttl = await eventTtl(eventId);
  await ddb.send(new PutCommand({ TableName: TABLE, Item: { pk: 'WACODE#' + code, sk: 'CODE', eventId, guestId, ttl }, ConditionExpression: 'attribute_not_exists(pk)' }));
  await ddb.send(new PutCommand({ TableName: TABLE, Item: { ...mine, code, ttl } }));
  return code;
}

export async function whatsappFor(eventId, guestId, lang = 'en') {
  const number = deps.number(); if (!number) return null;
  const code = await guestCode(eventId, guestId);
  return { number, code, text: SAY[lang === 'hi' ? 'hi' : 'en'].start(code) };
}

async function link(from, code) {
  const { Item } = await ddb.send(new GetCommand({ TableName: TABLE, Key: { pk: 'WACODE#' + code, sk: 'CODE' } }));
  if (!Item) return null;
  const who = { eventId: Item.eventId, guestId: Item.guestId };
  await ddb.send(new PutCommand({ TableName: TABLE, Item: { pk: senderKey(from), sk: 'LINK', ...who, ttl: Item.ttl } }));
  return who;
}

async function linked(from) {
  const { Item } = await ddb.send(new GetCommand({ TableName: TABLE, Key: { pk: senderKey(from), sk: 'LINK' } }));
  return Item ? { eventId: Item.eventId, guestId: Item.guestId } : null;
}

async function guestOf({ eventId, guestId }) {
  try { return await read(eventId, b => { const g = b.guest(guestId); return { rsvp: g.rsvp, lang: b.meta.lang, hostPhone: b.meta.hosts.find(h => h.phone)?.phone }; }, { missing: 'gone' }); }
  catch (e) { if (e instanceof Problem) return null; throw e; }
}

export async function send(to, body) {
  const message = { messaging_product: 'whatsapp', recipient_type: 'individual', to: String(to), type: 'text', text: { preview_url: false, body: body.slice(0, REPLY_MAX) } };
  await deps.social().send(new SendWhatsAppMessageCommand({ originationPhoneNumberId: deps.phoneId(), metaApiVersion: META_API_VERSION, message: new TextEncoder().encode(JSON.stringify(message)) }));
}

const LEADING = /^[\s.,!?।:-]+/;
export function withoutStart(text, code) {
  if (!code) return text.trim();
  for (const lang of ['en', 'hi']) { const start = SAY[lang].start(code); if (text.toLowerCase().startsWith(start.toLowerCase())) return text.slice(start.length).replace(LEADING, '').trim(); }
  return text.replace(CODE, '').replace(LEADING, '').trim();
}

const log = said => console.log(JSON.stringify({ event: 'whatsapp', ...said }));

export async function reply(message) {
  const from = message.from, text = message.type === 'text' ? String(message.text?.body ?? '').trim() : '';
  if (!await allowed(senderKey(from), 'whatsapp', MESSAGES_PER_MINUTE)) { log({ outcome: 'busy' }); return both('busy'); }
  if (!text) { log({ outcome: 'not-text', type: message.type }); return both('text'); }

  const code = text.match(CODE)?.[1]?.toLowerCase(), fresh = code && await link(from, code);
  const who = fresh || await linked(from), guest = who && await guestOf(who);
  if (!guest) { log({ outcome: code ? 'bad-code' : 'not-linked' }); return both('unknown'); }
  const lang = langOf(text, guest.lang), question = withoutStart(text, code);
  if (guest.rsvp === 'no') { log({ outcome: 'declined' }); return SAY[lang].declined; }
  if (fresh && !question) { log({ outcome: 'linked' }); return greeting(who.eventId, lang); }
  const r = await answer({ eventId: who.eventId, guestId: who.guestId, channel: 'whatsapp', question, lang });
  const said = [fresh ? await greeting(who.eventId, lang) : '', r.text, r.handover && !r.emergency && guest.hostPhone ? SAY[lang].ring(guest.hostPhone) : ''].filter(Boolean).join('\n\n');
  log({ outcome: r.emergency ? 'emergency' : r.handover ? 'handover' : 'answered' });
  return said;
}

async function once(id) {
  try { await ddb.send(new PutCommand({ TableName: TABLE, Item: { ...seenKey(id), ttl: Math.floor(Date.now() / 1000) + SEEN_SECONDS }, ConditionExpression: 'attribute_not_exists(pk)' })); return true; }
  catch (e) { if (e.name === 'ConditionalCheckFailedException') return false; throw e; }
}

export function messagesOf(snsMessage) {
  const envelope = JSON.parse(snsMessage), entry = typeof envelope.whatsAppWebhookEntry === 'string' ? JSON.parse(envelope.whatsAppWebhookEntry) : envelope.whatsAppWebhookEntry;
  return (entry?.changes ?? []).filter(c => c.field === 'messages').flatMap(c => c.value?.messages ?? []);
}

export async function handler(event) {
  for (const record of event.Records ?? []) {
    for (const message of messagesOf(record.Sns.Message)) {
      if (!message.id || !message.from || !await once(message.id)) continue;
      let body;
      try { body = await reply(message); }
      catch (e) { if (e instanceof Problem) body = e.message; else { console.error(JSON.stringify({ event: 'whatsapp', error: e?.name })); body = both('broken'); } }
      try { await send(message.from, body); }
      catch (e) { await ddb.send(new DeleteCommand({ TableName: TABLE, Key: seenKey(message.id) })); console.error(JSON.stringify({ event: 'whatsapp', error: e?.name, stage: 'send' })); throw e; }
    }
  }
}

