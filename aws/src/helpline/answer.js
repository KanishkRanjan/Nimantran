import { GetCommand, QueryCommand } from '@aws-sdk/lib-dynamodb';
import { BedrockRuntimeClient, ConverseCommand, ApplyGuardrailCommand } from '@aws-sdk/client-bedrock-runtime';
import { BedrockAgentRuntimeClient, RetrieveCommand } from '@aws-sdk/client-bedrock-agent-runtime';
import { EventBridgeClient, PutEventsCommand } from '@aws-sdk/client-eventbridge';
import { Problem } from '../../../src/event.js';
import { read, ddb, TABLE } from '../store.js';
import { catchUp } from './facts.js';
import { saveAsk } from './asks.js';
import { asksAboutStatus, tripStatusLine, liveStatus } from './status-reader.js';

export const SOURCE = 'nimantran.helpline', HANDOVER = 'HANDOVER', CHANNELS = ['web', 'call', 'whatsapp', 'host'];
export const PASSAGES = 5, QUESTION_MAX = 500, NAME_PART_MIN = 3;
const ANSWER_TOKENS = 220;

let clients = {};
export const deps = {
  model: () => clients.model ||= new BedrockRuntimeClient({}),
  kb: () => clients.kb ||= new BedrockAgentRuntimeClient({}),
  bus: () => clients.bus ||= new EventBridgeClient({}),
  modelId: () => process.env.HELPLINE_MODEL_ID,
  knowledgeBase: () => process.env.HELPLINE_KB_ID,
  guardrail: () => ({ id: process.env.HELPLINE_GUARDRAIL_ID, version: process.env.HELPLINE_GUARDRAIL_VERSION }),
  catchUp,
  status: liveStatus,
};

export const SAY = {
  en: {
    greeting: host => `This is an AI helpline answering for ${host}. Ask about the schedule, the venue, parking, food or your room.`,
    handover: 'I’m not sure about that, so I’ve asked the family to get back to you. They can see your question.',
    emergency: 'Please ring 112 now for emergency help. I have told the family at the same moment.',
  },
  hi: {
    greeting: host => `यह ${host} की ओर से AI हेल्पलाइन है। कार्यक्रम, जगह, पार्किंग, खाने या अपने कमरे के बारे में पूछें।`,
    handover: 'मुझे इसका पक्का जवाब नहीं पता, इसलिए मैंने परिवार को बता दिया है। वे आपका सवाल देख सकते हैं और आपसे संपर्क करेंगे।',
    emergency: 'कृपया अभी 112 पर फ़ोन करें। मैंने इसी समय परिवार को भी बता दिया है।',
  },
};

const EMERGENCY = [
  /\b(emergency|ambulance|accident|fire|heart attack|chest pain|unconscious|fainted|faint|bleeding|can'?t breathe|not breathing|collapsed?|stroke|seizure|police|injured|hurt badly)\b/i,
  /\b(behosh|aag lagi|hadsa|khoon|saans nahi|dil ka daura)\b/i,
  /(आपातकाल|एम्बुलेंस|एंबुलेंस|दुर्घटना|हादसा|आग लग|दिल का दौरा|बेहोश|खून|सांस नहीं|साँस नहीं|पुलिस|चोट)/,
];
export const isEmergency = question => EMERGENCY.some(re => re.test(question));
export const langOf = (question, fallback = 'en') => /[\u0900-\u097F]/.test(question) ? 'hi' : fallback === 'hi' ? 'hi' : 'en';

const COMMON = new Set(['and', 'the', 'family', 'ji', 'with', 'parivar', 'और', 'जी', 'परिवार', 'mr', 'mrs', 'dr', 'uncle', 'aunty', 'auntie']);
const parts = name => String(name ?? '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(p => p.length >= NAME_PART_MIN && !COMMON.has(p));

export function asksAboutOthers(question, others, own = []) {
  const mine = new Set(own.flatMap(parts)), words = new Set(parts(question));
  return others.some(name => parts(name).some(p => !mine.has(p) && words.has(p)));
}

const IST = { timeZone: 'Asia/Kolkata' };
const at = (s, opts) => new Intl.DateTimeFormat('en-IN', { ...IST, ...opts }).format(new Date(s + ':00+05:30'));
const longTime = s => at(s, { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' });
const named = n => typeof n === 'string' ? n : n?.en;

async function items(eventId, prefix) {
  const out = []; let ExclusiveStartKey;
  do {
    const r = await ddb.send(new QueryCommand({ TableName: TABLE, ConsistentRead: true, KeyConditionExpression: 'pk = :p AND begins_with(sk, :s)', ExpressionAttributeValues: { ':p': 'E#' + eventId, ':s': prefix }, ExclusiveStartKey }));
    out.push(...r.Items); ExclusiveStartKey = r.LastEvaluatedKey;
  } while (ExclusiveStartKey);
  return out;
}

export function liveFacts({ meta, coming, reached, places = [], own = null, now }) {
  const lines = [], venue = [meta.venue, meta.city].filter(Boolean).join(', ');
  if (venue) lines.push(`The event is at ${venue}.`);
  const sessions = meta.sessions?.length ? meta.sessions : [{ start: meta.start, place: meta.venue }];
  for (const s of sessions) if (s.start) lines.push(`${s.name ? s.name + ' starts' : 'It starts'} on ${longTime(s.start)}${s.place && s.place !== meta.venue ? ` at ${s.place}` : ''}.`);
  lines.push(`Right now ${reached} of the ${coming} guests expected have reached the venue (counted by the hosts’ guest book at ${at(new Date(now + 330 * 60000).toISOString().slice(0, 16), { hour: 'numeric', minute: '2-digit' })}).`);
  const gates = places.filter(p => p.kind === 'gate');
  for (const g of gates) lines.push(`${named(g.name)} is an entry gate${g.main ? ', the main one' : ''}${g.stepFree ? ', with no steps (step-free)' : ''}.${g.note ? ' ' + named(g.note) : ''}`);
  for (const l of places.filter(p => p.kind === 'lot')) lines.push(`${named(l.name)} is a parking lot. From it, walk to ${named(gates.find(g => g.id === l.gate)?.name) ?? 'the gate'}${l.stepFree ? ' on a step-free path' : ''}.`);
  for (const m of places.filter(p => p.kind === 'landmark')) lines.push(`${named(m.name)} is a landmark near the venue.${m.note ? ' ' + named(m.note) : ''}`);
  if (!places.some(p => p.kind === 'lot')) lines.push('The hosts have not marked any parking lot.');
  if (own?.table) lines.push(`The caller’s own table is ${own.table}.`);
  if (own?.room) lines.push(`The caller’s own room is ${own.room}.`);
  return lines;
}

export const SYSTEM = `You answer questions from guests on a helpline that an AI runs for the hosts of an event.
Use only the FACTS. Never guess, and never add anything that is not in them.
If the FACTS do not answer the question, or the question is about another guest, reply with exactly ${HANDOVER} and nothing else.
Reply in the language and script the guest used: Hindi, English, or a mix of both.
At most two short sentences, spoken aloud to an older guest: no lists, no markdown, no links.
"The caller" in the FACTS is the guest asking.`;

async function retrieve(eventId, question) {
  const r = await deps.kb().send(new RetrieveCommand({ knowledgeBaseId: deps.knowledgeBase(), retrievalQuery: { text: question }, retrievalConfiguration: { vectorSearchConfiguration: { numberOfResults: PASSAGES, filter: { equals: { key: 'eventId', value: eventId } } } } }));
  return (r.retrievalResults ?? []).map(x => x.content?.text?.trim()).filter(Boolean);
}

async function ask(facts, question) {
  const r = await deps.model().send(new ConverseCommand({ modelId: deps.modelId(), system: [{ text: SYSTEM }], messages: [{ role: 'user', content: [{ text: `FACTS:\n${facts}\n\nQUESTION:\n${question}` }] }], inferenceConfig: { maxTokens: ANSWER_TOKENS, temperature: 0 } }));
  return (r.output?.message?.content ?? []).map(c => c.text ?? '').join('').trim();
}

async function check(facts, question, text) {
  const { id, version } = deps.guardrail();
  const r = await deps.model().send(new ApplyGuardrailCommand({ guardrailIdentifier: id, guardrailVersion: version, source: 'OUTPUT', content: [
    { text: { text: facts, qualifiers: ['grounding_source'] } }, { text: { text: question, qualifiers: ['query'] } }, { text: { text, qualifiers: ['guard_content'] } }] }));
  const filters = (r.assessments ?? []).flatMap(a => a.contextualGroundingPolicy?.filters ?? []);
  const score = type => filters.find(f => f.type === type)?.score ?? null;
  return { passed: r.action !== 'GUARDRAIL_INTERVENED', grounding: score('GROUNDING'), relevance: score('RELEVANCE') };
}

async function tell(kind, detail) {
  const r = await deps.bus().send(new PutEventsCommand({ Entries: [{ Source: SOURCE, DetailType: kind, Detail: JSON.stringify(detail) }] }));
  if (r.FailedEntryCount) throw Object.assign(new Error('EventBridge refused an event'), { name: 'EventRefused' });
}

const log = said => console.log(JSON.stringify({ event: 'helpline', ...said }));

async function caller(eventId, guestId, now) {
  return read(eventId, b => {
    const all = b.guests(), me = guestId ? b.guest(guestId) : null, people = l => l.reduce((n, g) => n + g.size, 0);
    return { meta: b.meta, me: me && { id: me.id, name: me.name, trip: me.trip }, others: all.filter(g => g.id !== guestId).map(g => g.name), coming: people(all.filter(g => g.rsvp === 'yes')), reached: people(all.filter(g => g.arrived)) };
  }, { missing: 'This event isn’t here any more.' });
}

async function handOver(base, reason, extra = {}) {
  if (base.channel !== 'host') { const askId = await saveAsk(base.eventId, { guestId: base.guestId, channel: base.channel, reason, question: base.question }); await tell('helpline.handover', { eventId: base.eventId, guestId: base.guestId, channel: base.channel, reason, askId }); }
  log({ channel: base.channel, grounded: false, handover: true, reason, ...extra });
  return { text: SAY[base.lang].handover, grounded: false, handover: true };
}

export async function greeting(eventId, lang = 'en') {
  const meta = await read(eventId, b => b.meta, { missing: 'This event isn’t here any more.' });
  return SAY[lang === 'hi' ? 'hi' : 'en'].greeting(meta.hosts[0].name);
}

export async function answer({ eventId, guestId = null, channel, question, lang }, now = Date.now()) {
  if (!CHANNELS.includes(channel)) throw new Problem(400, 'Unknown channel.');
  if (typeof question !== 'string' || !question.trim() || question.length > QUESTION_MAX) throw new Problem(400, `Ask in up to ${QUESTION_MAX} letters.`);
  question = question.trim();
  const who = await caller(eventId, guestId, now), base = { eventId, guestId, channel, question, lang: langOf(question, lang ?? who.meta.lang) };

  if (isEmergency(question)) {
    if (channel !== 'host') { const askId = await saveAsk(eventId, { guestId, channel, reason: 'emergency', question, emergency: true }); await tell('helpline.emergency', { eventId, guestId, channel, askId }); }
    log({ channel, grounded: true, handover: true, reason: 'emergency' });
    return { text: SAY[base.lang].emergency, grounded: true, handover: true, emergency: true };
  }
  if (asksAboutOthers(question, who.others, [who.me?.name, ...who.meta.hosts.map(h => h.name)])) return handOver(base, 'other-guest');

  await deps.catchUp().catch(() => {});
  const [passages, places, own] = await Promise.all([
    retrieve(eventId, question),
    items(eventId, 'PLACE#').then(l => l.map(i => i.place).filter(Boolean)),
    guestId ? ddb.send(new GetCommand({ TableName: TABLE, Key: { pk: 'E#' + eventId, sk: 'ARRIVE#' + guestId } })).then(r => r.Item ?? null) : null,
  ]);
  const trip = asksAboutStatus(question) && who.me?.trip ? await tripStatusLine(who.me.trip, now, deps.status) : null;
  const facts = [...liveFacts({ meta: who.meta, coming: who.coming, reached: who.reached, places, own, now }), ...(trip ? [trip] : []), ...passages].join('\n');
  const text = await ask(facts, question);
  if (!text || text.includes(HANDOVER)) return handOver(base, 'not-in-facts', { passages: passages.length });
  const verdict = await check(facts, question, text);
  if (!verdict.passed) return handOver(base, 'guardrail', { grounding: verdict.grounding, relevance: verdict.relevance, passages: passages.length });
  log({ channel, grounded: true, handover: false, grounding: verdict.grounding, relevance: verdict.relevance, passages: passages.length });
  return { text, grounded: true, handover: false };
}
