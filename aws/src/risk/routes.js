import { Problem } from '../../../src/wedding.js';
import { rankByRisk, score } from './score.js';
import { loadData } from './data.js';
import { overseasPlan } from './overseas.js';

export const MAX_LEGS = 20;
const MODES = ['train', 'flight', 'road'], TIME = /^\d{4}-\d\d-\d\dT\d\d:\d\d$/;

export function leg(o) {
  if (!o || !MODES.includes(o.mode)) throw new Problem(400, 'Each leg needs a mode: train, flight or road.');
  if (!TIME.test(o.dep) || (o.arr && !TIME.test(o.arr))) throw new Problem(400, 'Times look like 2026-12-26T06:30.');
  const text = (v, n = 60) => v === undefined ? undefined : String(v).slice(0, n);
  const b = o.booking && { status: text(o.booking.status, 12), position: o.booking.position, simulated: !!o.booking.simulated };
  return { id: text(o.id, 24), label: text(o.label), mode: o.mode, number: text(o.number, 24), airline: text(o.airline, 3), dep: o.dep, arr: o.arr, from: text(o.from), to: text(o.to), via: Array.isArray(o.via) ? o.via.slice(0, 6).map(v => text(v)) : undefined, booking: b };
}

export const routes = {
  async 'POST /api/risk/score'(body, { now = Date.now() } = {}) {
    const data = await loadData();
    if (Array.isArray(body?.legs)) {
      if (!body.legs.length || body.legs.length > MAX_LEGS) throw new Problem(400, `Send 1 to ${MAX_LEGS} legs.`);
      return { ranked: rankByRisk(body.legs.map(leg), { now, data }) };
    }
    return score(leg(body?.leg), { now, data });
  },
  async 'POST /api/risk/overseas'(body, { now = Date.now() } = {}) {
    const { event, guest, pickup } = body || {};
    if (!event || !guest?.tz) throw new Problem(400, 'Send the event and the guest with their time zone.');
    try { return overseasPlan({ event, guest, pickup }, { now, data: await loadData() }); } catch (e) { throw new Problem(400, e.message); }
  }
};
