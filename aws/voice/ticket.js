// No dependencies, so the API can import this file on its own. Both functions are synchronous.
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
export const LIFE = 60; // seconds
const FORM = /^([a-z0-9]{1,40})\.([a-z0-9]{1,40})\.([a-z0-9]{1,9})\.([\w-]{12})\.([\w-]{22})$/;
const mac = (body, secret) => { if (typeof secret !== 'string' || secret.length < 32) throw new Error('The voice secret must have at least 32 characters.'); return createHmac('sha256', secret).update('nimantran-voice-1.' + body).digest().subarray(0, 16); };

export function sign({ eventId, guestId }, secret, now = Date.now()) {
  const body = [eventId, guestId, (Math.floor(now / 1000) + LIFE).toString(36), randomBytes(9).toString('base64url')].join('.'), ticket = `${body}.${mac(body, secret).toString('base64url')}`;
  if (!FORM.test(ticket)) throw new Error('These ids can’t go in a ticket.');
  return ticket;
}
export function verify(ticket, secret, now = Date.now()) {
  const m = typeof ticket === 'string' && ticket.length <= 140 && FORM.exec(ticket); if (!m) return null;
  const given = Buffer.from(m[5], 'base64url'), want = mac(ticket.slice(0, ticket.lastIndexOf('.')), secret);
  if (given.length !== want.length || !timingSafeEqual(given, want)) return null;
  const expires = parseInt(m[3], 36), t = Math.floor(now / 1000);
  return expires > t && expires <= t + LIFE + 5 ? { eventId: m[1], guestId: m[2], nonce: m[4], expires } : null;
}
