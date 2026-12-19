export const $ = (s, el = document) => el.querySelector(s);
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ESC[c]);
export const count = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
export class ApiError extends Error { constructor(status, message) { super(message); this.status = status; } }
export async function call(path, token, body) {
  let r; try { r = await fetch(path, { method: body ? 'POST' : 'GET', headers: { ...(token && { authorization: 'Bearer ' + token }), ...(body && { 'content-type': 'application/json' }) }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(20000) }); }
  catch { throw new ApiError(0, 'No connection. Check your internet and try again.'); }
  const data = await r.json().catch(() => ({})); if (!r.ok) throw new ApiError(r.status, data.error || 'Something went wrong. Try again.'); return data;
}
// What this server can do beyond the basic book. Only the AWS one says anything here; a failed check just means no extras for now.
let can; export const extras = () => can ||= call('/api/health').then(h => ({ aws: h.aws === true, voice: h.aws === true && h.voice === true, live: h.aws === true && h.live === true, helpline: h.aws === true && h.helpline === true, arrivals: h.aws === true && h.arrivals === true }), () => { can = null; return {}; });
let t; export function toast(m) { const el = $('#toast'); el.textContent = m; el.classList.add('on'); clearTimeout(t); t = setTimeout(() => el.classList.remove('on'), 3800); }
// Times are stored as Indian time, whatever the phone is set to.
export function when(s, lang = 'en', o = { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) {
  const d = new Date(s + ':00+05:30'), f = x => new Intl.DateTimeFormat(lang === 'hi' ? 'hi-IN-u-nu-latn' : 'en-IN', { ...x, timeZone: 'Asia/Kolkata' }).format(d);
  if (lang !== 'hi' || !o.hour) return f(o);
  const { hour, minute, ...day } = o, h = +s.slice(11, 13), part = h < 4 ? 'रात' : h < 12 ? 'सुबह' : h < 16 ? 'दोपहर' : h < 20 ? 'शाम' : 'रात';
  return `${f(day)}, ${part} ${h % 12 || 12}:${s.slice(14, 16)} बजे`;
}
export const stamp = ms => new Date(ms + 330 * 60000).toISOString().slice(0, 16);
export const copy = async s => { try { await navigator.clipboard.writeText(s); return true; } catch { return false; } };
export const values = form => Object.fromEntries(new FormData(form));
