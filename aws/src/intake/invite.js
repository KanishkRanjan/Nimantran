import { randomUUID } from 'node:crypto';
import { S3Client, PutObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3';
import { BedrockDataAutomationRuntimeClient, InvokeDataAutomationAsyncCommand, GetDataAutomationStatusCommand } from '@aws-sdk/client-bedrock-data-automation-runtime';
import { GeoPlacesClient, SearchTextCommand } from '@aws-sdk/client-geo-places';
import { PutCommand } from '@aws-sdk/lib-dynamodb';
import { ddb, TABLE } from '../store.js';

export const LOW_CONFIDENCE = 0.7, MAX_BYTES = 10 * 1024 * 1024, POLL_MS = 2000, MAX_POLLS = 120;
export const TYPES = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png' };
const DAY_SECONDS = 86400, KEEP_AFTER_DAYS = 7, KEEP_UNDATED_DAYS = 90;
const INDIA_CENTRE = [78.9629, 20.5937];
const ID = /^[A-Za-z0-9-]{1,64}$/, DATE = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/;
const DONE = 'Success', FAILED = ['ServiceError', 'ClientError'];

let s3, bda, places;
export const io = {
  ddb, now: () => Date.now(), sleep: ms => new Promise(r => setTimeout(r, ms)),
  get s3() { return s3 ||= new S3Client({}); }, set s3(v) { s3 = v; },
  get bda() { return bda ||= new BedrockDataAutomationRuntimeClient({}); }, set bda(v) { bda = v; },
  get places() { return places ||= new GeoPlacesClient({}); }, set places(v) { places = v; }
};
const env = name => { const v = process.env[name]; if (!v) throw new Error(`${name} is not set`); return v; };

export class IntakeError extends Error { constructor(name, message) { super(message); this.name = name; } }
const need = (ok, message) => { if (!ok) throw new IntakeError('BadInput', message); };

export const cardKey = ({ travellerId, docId, type }) => `cards/${travellerId}/${docId}.${TYPES[type]}`;
const resultPrefix = ({ travellerId, docId }) => `bda/${travellerId}/${docId}/`;
const s3Uri = key => `s3://${env('INTAKE_BUCKET')}/${key}`;
const fromUri = uri => { const m = /^s3:\/\/([^/]+)\/(.+)$/.exec(uri); if (!m) throw new Error('Not an S3 address'); return { Bucket: m[1], Key: m[2] }; };

export function checkFile(file) {
  need(ID.test(file.travellerId || ''), 'travellerId must be letters, digits or -');
  need(ID.test(file.docId || ''), 'docId must be letters, digits or -');
  need(TYPES[file.type], 'A card must be a PDF, JPEG or PNG');
  return { ...file, key: cardKey(file) };
}

export async function storeInvite({ travellerId, type, body }) {
  need(body?.length, 'The card is empty');
  need(body.length <= MAX_BYTES, 'The card is larger than 10 MB');
  const file = checkFile({ travellerId, type, docId: randomUUID() });
  await io.s3.send(new PutObjectCommand({ Bucket: env('INTAKE_BUCKET'), Key: file.key, Body: body, ContentType: type }));
  return file;
}

async function readJson(uri) {
  const { Body } = await io.s3.send(new GetObjectCommand(fromUri(uri)));
  return JSON.parse(await Body.transformToString());
}

export async function extract(file) {
  const { invocationArn } = await io.bda.send(new InvokeDataAutomationAsyncCommand({
    clientToken: file.docId,
    inputConfiguration: { s3Uri: s3Uri(file.key) },
    outputConfiguration: { s3Uri: s3Uri(resultPrefix(file)) },
    dataAutomationConfiguration: { dataAutomationProjectArn: env('INTAKE_PROJECT_ARN'), stage: 'LIVE' },
    dataAutomationProfileArn: env('INTAKE_PROFILE_ARN')
  }));
  for (let n = 0; n < MAX_POLLS; n++) {
    const s = await io.bda.send(new GetDataAutomationStatusCommand({ invocationArn }));
    if (s.status === DONE) return customOutput(await readJson(s.outputConfiguration.s3Uri));
    if (FAILED.includes(s.status)) throw new IntakeError('ReadFailed', `Data Automation stopped: ${s.errorType || s.status}`);
    await io.sleep(POLL_MS);
  }
  throw new IntakeError('ReadTimedOut', 'Data Automation took too long');
}

async function customOutput(metadata) {
  const segments = (metadata.output_metadata || []).flatMap(a => a.segment_metadata || []);
  const match = segments.find(s => s.custom_output_status === 'MATCH' && s.custom_output_path);
  if (!match) throw new IntakeError('NotAnInvite', 'This file doesn’t look like an invitation card');
  return readJson(match.custom_output_path);
}

const blank = v => v === undefined || v === null || (typeof v === 'string' && !v.trim());

export function field(value, scored, { date = false } = {}) {
  const v = blank(value) ? null : typeof value === 'string' ? value.trim() : value;
  const confidence = typeof scored?.confidence === 'number' ? scored.confidence : 0;
  const low = v === null || confidence < LOW_CONFIDENCE || (date && !DATE.test(v));
  return { value: v, confidence, low };
}

const optional = (value, scored, opts) => blank(value) ? { value: null, confidence: scored?.confidence ?? 0, low: false } : field(value, scored, opts);

export function mapInvite(output) {
  const values = output.inference_result || {}, scores = (output.explainability_info || [])[0] || {};
  const sessionScores = Array.isArray(scores.sessions) ? scores.sessions : [];
  const sessions = (values.sessions || []).map((s, i) => {
    const c = sessionScores[i] || {};
    return { name: field(s.name, c.name), start: field(s.start, c.start, { date: true }), end: optional(s.end, c.end, { date: true }), venue: optional(s.venue, c.venue) };
  });
  const invite = { event: field(values.event, scores.event), venue: field(values.venue, scores.venue), sessions, blueprint: { name: output.matched_blueprint?.name || null, confidence: output.matched_blueprint?.confidence ?? 0 } };
  return { ...invite, review: needsReview(invite) };
}

function needsReview({ event, venue, sessions }) {
  const top = Object.entries({ event, venue }).filter(([, f]) => f.low).map(([k]) => k);
  const inner = sessions.flatMap((s, i) => ['name', 'start', 'end', 'venue'].filter(k => s[k].low).map(k => `sessions.${i}.${k}`));
  return [...top, ...inner];
}

export async function locate(text, { near = INDIA_CENTRE } = {}) {
  if (!text) return null;
  const { ResultItems = [] } = await io.places.send(new SearchTextCommand({ QueryText: text, BiasPosition: near, MaxResults: 1, Language: 'en', IntendedUse: 'Storage' }));
  const best = ResultItems[0];
  if (!best?.Position) return null;
  return { lon: best.Position[0], lat: best.Position[1], label: best.Address?.Label || best.Title, placeId: best.PlaceId };
}

async function placeVenues(invite, opts) {
  const venues = [invite.venue, ...invite.sessions.map(s => s.venue)], found = new Map();
  for (const v of venues) {
    if (v.value && !found.has(v.value)) found.set(v.value, await locate(v.value, opts));
    v.place = v.value ? found.get(v.value) : null;
  }
  return invite;
}

export async function readInvite(file, opts = {}) {
  const checked = checkFile(file);
  const invite = mapInvite(await extract(checked));
  return { docId: checked.docId, ...(await placeVenues(invite, opts)) };
}

export function toCalendar(invite) {
  return invite.sessions.map(s => {
    const venue = s.venue.value ? s.venue : invite.venue;
    const title = s.name.value ? s.name : invite.event;
    return {
      title: title.value, start: s.start.value, end: s.end.value, venue: venue.value, place: venue.place ?? null,
      confidence: { title: title.confidence, start: s.start.confidence, end: s.end.confidence, venue: venue.confidence },
      review: [title, s.start, s.end, venue].some(f => f.low)
    };
  });
}

export function expiry(invite, now = io.now()) {
  const times = invite.sessions.flatMap(s => [s.start.value, s.end.value]).filter(v => v && DATE.test(v)).map(v => Date.parse(v.length === 10 ? v + 'T23:59Z' : v + 'Z'));
  const last = times.length ? Math.max(...times) / 1000 + KEEP_AFTER_DAYS * DAY_SECONDS : now / 1000 + KEEP_UNDATED_DAYS * DAY_SECONDS;
  return Math.floor(last);
}

export async function saveInvite(file, invite, state = 'read') {
  const { travellerId, docId, key } = checkFile(file), now = io.now();
  await io.ddb.send(new PutCommand({ TableName: TABLE, Item: { pk: 'U#' + travellerId, sk: 'DOC#' + docId, kind: 'invite', state, key, invite, at: now, ttl: invite ? expiry(invite, now) : Math.floor(now / 1000) + KEEP_UNDATED_DAYS * DAY_SECONDS } }));
}

export const log = (name, more) => console.log(JSON.stringify({ event: name, ...more }));

export async function handler(event) {
  const file = checkFile(event);
  try {
    const invite = await readInvite(file);
    await saveInvite(file, invite);
    log('intake.invite.read', { sessions: invite.sessions.length, review: invite.review.length });
    return { docId: file.docId, state: 'read', review: invite.review };
  } catch (e) {
    if (e.name !== 'NotAnInvite') { log('intake.invite.failed', { error: e.name }); throw e; }
    await saveInvite(file, null, 'unreadable');
    log('intake.invite.unreadable', {});
    return { docId: file.docId, state: 'unreadable', review: [] };
  }
}
