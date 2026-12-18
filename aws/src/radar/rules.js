const IST_OFFSET_MINUTES = 330, MINUTE = 60_000, HOUR = 60 * MINUTE, DAY = 24 * HOUR;

export const ARP_DAYS = 60, ARP_OPENS = '08:00';
export const TATKAL_DAYS = 1, TATKAL_AC_OPENS = '10:00', TATKAL_NON_AC_OPENS = '11:00';
export const AC_CLASSES = ['2A', '3A', '3E', 'CC', 'EC'];
export const CHART_HOURS = 8, EARLY_TRAIN_FROM = '05:00', EARLY_TRAIN_BEFORE = '14:00', EARLY_CHART_AT = '21:00';
export const WATCH_LEAD_MINUTES = 60;
export const KINDS = ['open', 'tatkal', 'chart'];

export const istMs = (date, clock) => Date.parse(`${date}T${clock}:00+05:30`);
export const istText = ms => new Date(ms + IST_OFFSET_MINUTES * MINUTE).toISOString().slice(0, 19);
const dateOf = dep => dep.slice(0, 10), clockOf = dep => dep.slice(11, 16);
const daysBefore = (date, days) => new Date(Date.parse(date + 'T00:00:00Z') - days * DAY).toISOString().slice(0, 10);

export const bookingOpens = dep => istMs(daysBefore(dateOf(dep), ARP_DAYS), ARP_OPENS);
export const tatkalOpens = (dep, cls) => istMs(daysBefore(dateOf(dep), TATKAL_DAYS), cls && !AC_CLASSES.includes(cls) ? TATKAL_NON_AC_OPENS : TATKAL_AC_OPENS);
const chartedNightBefore = dep => clockOf(dep) >= EARLY_TRAIN_FROM && clockOf(dep) < EARLY_TRAIN_BEFORE;
export const chartAt = dep => chartedNightBefore(dep) ? istMs(daysBefore(dateOf(dep), 1), EARLY_CHART_AT) : istMs(dateOf(dep), clockOf(dep)) - CHART_HOURS * HOUR;
export const watchAt = dep => chartAt(dep) - WATCH_LEAD_MINUTES * MINUTE;

export const watched = trip => trip?.mode === 'train' && !!trip.number && /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(trip.dep || '');

export function reminders(trip, { now }) {
  if (!watched(trip)) return [];
  const all = [{ kind: 'open', at: bookingOpens(trip.dep) }, { kind: 'tatkal', at: tatkalOpens(trip.dep, trip.cls) }, { kind: 'chart', at: watchAt(trip.dep) }];
  return all.filter(r => r.at > now);
}
