import { GetCommand, PutCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { trainNumber } from '../../../web/fog.js';
import { change, TABLE } from '../store.js';
import { Problem } from '../../../src/wedding.js';
import { io, field, extract, checkFile, storeInvite, IntakeError, log } from './invite.js';

export const storeTicket = storeInvite;
export const FLIGHT = /^[A-Z0-9]{2}\d{1,4}$/, PNR = /^(\d{10}|[A-Z0-9]{6})$/, MOMENT = /^\d{4}-\d\d-\d\dT\d\d:\d\d$/;
const DAY_SECONDS = 86400, KEEP_AFTER_DAYS = 7, KEEP_UNDATED_DAYS = 90;
const DROPS = { train: 'Station', flight: 'Airport' };
const NEEDED = ['number', 'dep', 'arr'];
const OUT = { number: 'number', dep: 'departure', arr: 'arrival' };

const tidy = value => typeof value === 'string' ? value.replace(/[\s-]+/g, '').toUpperCase() : value;
const scoredOk = (f, ok) => ({ ...f, low: f.low || !ok });

export function classify(raw) {
  const digits = trainNumber(raw);
  if (digits) return { mode: 'train', number: digits };
  const flight = tidy(raw);
  if (typeof flight === 'string' && FLIGHT.test(flight)) return { mode: 'flight', number: flight };
  return { mode: null, number: null };
}

export function mapTicket(output) {
  const values = output.inference_result || {}, scores = (output.explainability_info || [])[0] || {};
  const read = (k, opts) => field(values[k], scores[k], opts);
  const kind = classify(values.number), number = field(kind.number ?? values.number, scores.number);
  number.low = number.low || !kind.mode;
  const pnrRaw = field(tidy(values.pnr), scores.pnr), pnr = scoredOk(pnrRaw, pnrRaw.value === null || PNR.test(pnrRaw.value));
  const dep = read('departure'), arr = read('arrival');
  dep.low = dep.low || (dep.value !== null && !MOMENT.test(dep.value));
  arr.low = arr.low || (arr.value !== null && (!MOMENT.test(arr.value) || (dep.value && MOMENT.test(dep.value) && arr.value <= dep.value)));
  const ticket = { mode: kind.mode, pnr, number, from: read('from'), to: read('to'), dep, arr, blueprint: { name: output.matched_blueprint?.name || null, confidence: output.matched_blueprint?.confidence ?? 0 } };
  return { ...ticket, review: ['pnr', 'number', 'from', 'to', 'dep', 'arr'].filter(k => ticket[k].low) };
}

export async function readTicket(file) {
  const checked = checkFile(file);
  let output;
  try { output = await extract(checked); }
  catch (e) { throw e.name === 'NotAnInvite' ? new IntakeError('NotATicket', 'This file doesn’t look like a ticket') : e; }
  if (!/ticket/.test(output.matched_blueprint?.name || '')) throw new IntakeError('NotATicket', 'This file doesn’t look like a ticket');
  return { docId: checked.docId, ...mapTicket(output) };
}

export function ticketExpiry(ticket, now = io.now()) {
  const t = Date.parse((ticket?.arr?.value || '') + ':00+05:30');
  return Math.floor(Number.isNaN(t) ? now / 1000 + KEEP_UNDATED_DAYS * DAY_SECONDS : t / 1000 + KEEP_AFTER_DAYS * DAY_SECONDS);
}

export async function saveTicket(file, ticket, state = 'read') {
  const { travellerId, docId, key } = checkFile(file), now = io.now();
  await io.ddb.send(new PutCommand({ TableName: TABLE, Item: { pk: 'U#' + travellerId, sk: 'DOC#' + docId, kind: 'ticket', state, key, ticket, at: now, ttl: ticket ? ticketExpiry(ticket, now) : Math.floor(now / 1000) + KEEP_UNDATED_DAYS * DAY_SECONDS } }));
}

const bad = message => { throw new IntakeError('BadInput', message); };

export function tripFrom(ticket, { edits = {}, drop } = {}) {
  const pick = k => edits[k] !== undefined ? edits[k] : ticket[k].value;
  const mode = classify(edits.number ?? ticket.number.value).mode ?? bad('Check the train or flight number.');
  for (const k of NEEDED) if (!pick(k) || (edits[k] === undefined && ticket[k].low)) bad(`Check the ${OUT[k]} before sharing.`);
  const number = classify(pick('number')).number;
  return { mode, number, dep: pick('dep'), arr: pick('arr'), drop: drop || DROPS[mode] };
}

export async function shareTicket({ travellerId, docId, weddingId, token, consent, edits, drop }, opts = {}) {
  if (consent !== true) return { shared: false };
  const id = checkFile({ travellerId, docId, type: 'application/pdf' });
  const { Item } = await io.ddb.send(new GetCommand({ TableName: TABLE, Key: { pk: 'U#' + id.travellerId, sk: 'DOC#' + id.docId }, ConsistentRead: true }));
  if (!Item || Item.kind !== 'ticket' || Item.state === 'unreadable' || !Item.ticket) throw new IntakeError('BadInput', 'There is no ticket to share.');
  const trip = tripFrom(Item.ticket, { edits, drop });
  try {
    await change(weddingId, book => {
      const g = book.byToken(token);
      book.guestAct(token, 'rsvp', { rsvp: 'yes', size: g.size, city: g.city, elder: g.elder, trip });
    }, opts);
  } catch (e) { if (e instanceof Problem) throw new IntakeError('BadInput', e.message); throw e; }
  await io.ddb.send(new UpdateCommand({ TableName: TABLE, Key: { pk: 'U#' + id.travellerId, sk: 'DOC#' + id.docId }, UpdateExpression: 'SET #s = :s, sharedAt = :t', ExpressionAttributeNames: { '#s': 'state' }, ExpressionAttributeValues: { ':s': 'shared', ':t': io.now() } }));
  log('intake.ticket.shared', { mode: trip.mode });
  return { shared: true, trip };
}

export async function handler(event) {
  const file = checkFile(event);
  try {
    const ticket = await readTicket(file);
    await saveTicket(file, ticket);
    log('intake.ticket.read', { mode: ticket.mode, review: ticket.review.length });
    return { docId: file.docId, state: 'read', review: ticket.review };
  } catch (e) {
    if (e.name !== 'NotATicket') { log('intake.ticket.failed', { error: e.name }); throw e; }
    await saveTicket(file, null, 'unreadable');
    log('intake.ticket.unreadable', {});
    return { docId: file.docId, state: 'unreadable', review: [] };
  }
}
