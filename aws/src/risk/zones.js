export const EVENT_TZ = 'Asia/Kolkata';
const LOCAL = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)$/;

export const validZone = tz => { try { new Intl.DateTimeFormat('en', { timeZone: tz }); return true; } catch { return false; } };

const parts = (ms, tz) => Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', timeZoneName: 'shortOffset' }).formatToParts(ms).map(p => [p.type, p.value]));

export function offsetMinutes(ms, tz) {
  const name = parts(ms, tz).timeZoneName, m = /^GMT(?:([+-])(\d{1,2})(?::(\d\d))?)?$/.exec(name);
  if (!m) throw new Error('Unknown time zone ' + tz);
  return m[1] ? (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3] || 0)) : 0;
}

export function instant(local, tz = EVENT_TZ) {
  const m = LOCAL.exec(local);
  if (!m) throw new Error('Times look like 2026-12-26T06:30.');
  const asUtc = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  let ms = asUtc - offsetMinutes(asUtc, tz) * 60000;
  ms = asUtc - offsetMinutes(ms, tz) * 60000;
  return ms;
}

export function localIn(ms, tz) {
  const p = parts(ms, tz);
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

export function withOffset(local, tz) {
  const ms = instant(local, tz), o = offsetMinutes(ms, tz), a = Math.abs(o);
  return `${local}${o < 0 ? '-' : '+'}${String(Math.floor(a / 60)).padStart(2, '0')}:${String(a % 60).padStart(2, '0')}`;
}

export function inBoth(local, fromTz, eventTz, guestTz) {
  const ms = instant(local, fromTz);
  return { event: { tz: eventTz, local: localIn(ms, eventTz) }, guest: { tz: guestTz, local: localIn(ms, guestTz) } };
}
