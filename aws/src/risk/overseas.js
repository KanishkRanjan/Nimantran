import { score } from './score.js';
import { EVENT_TZ, validZone, inBoth, withOffset, instant, localIn } from './zones.js';

export const VISA_LINKS = [
  { name: 'Indian Visa Online (Government of India)', url: 'https://indianvisaonline.gov.in/evisa/' },
  { name: 'Ministry of External Affairs', url: 'https://www.mea.gov.in/' }
];
export const OFFICIAL_VISA_LINKS = { IN: VISA_LINKS };

export function visaReminder(guest, event, now) {
  const links = OFFICIAL_VISA_LINKS[event.country];
  if (!links || !guest.country || guest.country === event.country) return null;
  const flight = guest.flight, on = flight ? localIn(instant(flight.dep, guest.tz) - 30 * 86400000, guest.tz) : null;
  return {
    text: 'You are travelling to another country for this event. Check the entry rules for your passport on the official sites below before you book or fly. Nimantran gives no visa advice.',
    links, remindOn: on && instant(on, guest.tz) > now ? on : null
  };
}

export function overseasPlan({ event, guest, pickup }, { now = Date.now(), data } = {}) {
  const eventTz = event.tz || EVENT_TZ, guestTz = guest.tz;
  if (!validZone(eventTz) || !validZone(guestTz)) throw new Error('Unknown time zone.');
  const f = guest.flight, language = guest.language || 'en';
  const leg = f && { mode: 'flight', number: f.number, airline: f.airline, from: f.from, to: f.to, dep: withOffset(f.dep, guestTz), arr: withOffset(f.arr, eventTz) };
  const times = {
    ...(f && { departure: inBoth(f.dep, guestTz, eventTz, guestTz), arrival: inBoth(f.arr, eventTz, eventTz, guestTz) }),
    ...(pickup && { pickup: inBoth(pickup, eventTz, eventTz, guestTz) })
  };
  const fmt = t => `${t.event.local.replace('T', ' ')} ${eventTz} (${t.guest.local.replace('T', ' ')} ${guestTz} for you)`;
  const lines = language === 'en' && pickup ? [`Your pickup is at ${fmt(times.pickup)}.`] : [];
  return {
    eventId: event.eventId, guestId: guest.guestId, language, eventTz, guestTz, times, lines,
    risk: leg ? score(leg, { now, data }) : null,
    visa: visaReminder({ ...guest, tz: guestTz }, event, now)
  };
}
