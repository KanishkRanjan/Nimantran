// The front page simulation: a made-up wedding, flights and phone calls.
// Times are minutes from 26 Dec 00:00. The travel rules are the real ones, from plan.js.
import { allocate, packCars, CAR_SEATS } from './plan.js';
const NOW = 9 * 60, DEADLINE = 1440 + 17 * 60, MAX_TRIES = 3, LEASE = 14, RESTART = 26, LINES = 4;
const VENUE = { name: 'Udaipur', lat: 24.58, lon: 73.71 };
const t = (day, h, m = 0) => (day - 26) * 1440 + h * 60 + m;
const CITIES = {
  Delhi: { lat: 28.61, lon: 77.21, guests: 96, flyShare: .62, flight: ['214', t(26, 14), t(26, 15, 20)], other: ['train', t(26, 19), t(27, 7, 40)] },
  Mumbai: { lat: 19.08, lon: 72.88, guests: 74, flyShare: .75, flight: ['308', t(26, 13), t(26, 14, 25)], other: ['train', t(26, 23), t(27, 14, 30)] },
  Jaipur: { lat: 26.91, lon: 75.79, guests: 60, flyShare: 0, other: ['road', t(27, 7), t(27, 14)] },
  Bengaluru: { lat: 12.97, lon: 77.59, guests: 46, flyShare: 1, flight: ['451', t(26, 12), t(26, 14, 20)] },
  Lucknow: { lat: 26.85, lon: 80.95, guests: 36, flyShare: 0, other: ['train', t(26, 16), t(27, 9)] },
  Kolkata: { lat: 22.57, lon: 88.36, guests: 34, flyShare: 1, flight: ['562', t(26, 15), t(26, 17, 50)] },
  Hyderabad: { lat: 17.39, lon: 78.49, guests: 30, flyShare: 1, flight: ['677', t(26, 16), t(26, 18)] },
  Indore: { lat: 22.72, lon: 75.86, guests: 24, flyShare: 0, other: ['road', t(27, 8), t(27, 14, 30)] }
};
const VIA = { Ahmedabad: { lat: 23.02, lon: 72.57 }, Mumbai: CITIES.Mumbai, Delhi: CITIES.Delhi };
const opt = (id, label, mode, dep, arr, seats, changes = 0, via = null, drop = 'Airport') => ({ id, label, mode, dep, arr, seats, changes, via, drop });
const OPTIONS = {
  Delhi: [opt('d1', 'Next morning’s flight', 'flight', t(27, 8, 10), t(27, 9, 30), 14), opt('d2', 'Overnight train', 'train', t(26, 19), t(27, 7, 40), 28, 0, null, 'Station'), opt('d3', 'Shared car', 'road', t(26, 12), t(26, 23, 30), 24, 0, null, 'Gate')],
  Mumbai: [opt('m1', 'Evening flight', 'flight', t(26, 20, 30), t(26, 22), 10), opt('m2', 'Overnight train', 'train', t(26, 23), t(27, 14, 30), 26, 0, null, 'Station'), opt('m3', 'Flight to Ahmedabad, then car', 'flight', t(26, 15), t(26, 21), 30, 1, 'Ahmedabad', 'Gate')],
  Bengaluru: [opt('b1', 'Flight through Mumbai', 'flight', t(26, 16), t(27, 9, 30), 16, 1, 'Mumbai'), opt('b2', 'Flight to Ahmedabad, then car', 'flight', t(26, 18), t(27, 1, 30), 24, 1, 'Ahmedabad', 'Gate')],
  Kolkata: [opt('k1', 'Flight through Delhi', 'flight', t(27, 6), t(27, 12, 30), 14, 1, 'Delhi'), opt('k2', 'Flight to Ahmedabad, then car', 'flight', t(27, 5, 30), t(27, 13, 30), 12, 1, 'Ahmedabad', 'Gate')],
  Hyderabad: [opt('h1', 'Flight through Mumbai', 'flight', t(26, 17), t(27, 9), 16, 1, 'Mumbai'), opt('h2', 'Flight to Ahmedabad, then car', 'flight', t(26, 19), t(27, 2), 20, 1, 'Ahmedabad', 'Gate')]
};
const FIRST = 'Asha Rohan Sunita Vikram Neha Imran Kavita Arjun Farah Manoj Pooja Dev Leela Sameer Anita Joseph Ritu Harpreet Nisha Gopal'.split(' ');
const LAST = 'Mehta Verma Iyer Khan Reddy Bose Gupta Singh Nair Das Joshi Rao Kapoor Pillai Jain Thomas Saxena Gill Mishra Shetty'.split(' ');

function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let x = Math.imul(seed ^ seed >>> 15, 1 | seed); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; }; }

function makeWedding(seed = 27) {
  const r = rng(seed), list = [], used = new Set(); let id = 0;
  for (const [city, c] of Object.entries(CITIES)) {
    let left = c.guests, flyLeft = Math.round(c.guests * c.flyShare);
    while (left > 0) {
      const size = Math.min(left, flyLeft > 0 ? flyLeft : left, 1 + Math.floor(r() * 5)), fly = flyLeft > 0;
      let name; do { name = FIRST[Math.floor(r() * 20)] + ' ' + LAST[Math.floor(r() * 20)]; } while (used.has(name)); used.add(name);
      const leg = fly ? ['flight', c.flight[1], c.flight[2]] : c.other;
      list.push({ id: id++, name, city, size, elder: r() < .34, flight: fly ? c.flight[0] : null, trip: { mode: leg[0], dep: leg[1], arr: leg[2], via: null, label: leg[0] }, status: 'ontrack', tries: 0 });
      left -= size; if (fly) flyLeft -= size;
    }
  }
  return list;
}
const flights = Object.entries(CITIES).filter(([, c]) => c.flight).map(([city, c]) => ({ no: c.flight[0], city }));

class Replan {
  constructor(households, flightNo, seed = 5) {
    this.all = households; this.flight = flightNo; this.seed = seed; this.tick = 0; this.journal = []; this.phase = 'planned';
    this.hit = households.filter(h => h.flight === flightNo); this.city = this.hit[0].city;
    this.options = OPTIONS[this.city]; 
    this.workers = [0, 1].map(id => ({ id, up: true, back: 0 })); this.leases = new Map(); this.queue = [];
    const { assign, seats } = allocate(this.hit, this.options, { now: NOW, deadline: DEADLINE }); this.seats = seats;
    for (const h of this.hit) { h.plan = this.options.find(o => o.id === assign[h.id]) || null; h.status = h.plan ? 'planned' : 'family'; if (!h.plan) h.why = 'No seats in time'; }
    this.cars = packCars(this.hit.filter(h => h.plan && h.plan.drop !== 'Gate').map(h => ({ id: h.id, size: h.size, arr: h.plan.arr, drop: h.plan.drop })));
  }
  approve() {
    if (this.phase !== 'planned') return;
    this.phase = 'calling';
    for (const h of this.hit) if (h.plan) { h.status = 'queued'; this.queue.push({ id: h.id, ready: 0 }); }
  }
  log(type, h, extra) { this.journal.push({ tick: this.tick, type, id: h.id, try: h.tries, ...extra }); }
  chance(h) { return rng(this.seed * 7919 + h.id * 131 + h.tries * 17)(); }
  stopWorker(id) { const w = this.workers[id]; if (w.up) { w.up = false; w.back = this.tick + RESTART; } }
  step() {
    if (this.phase !== 'calling') return; this.tick++;
    for (const w of this.workers) if (!w.up && this.tick >= w.back) w.up = true;
    for (const [id, l] of [...this.leases]) {
      const h = this.all[id], w = this.workers[l.worker];
      // A lease belongs to the worker run that took it: a restarted worker cannot finish an old call.
      if (w.up && l.run === w.back) {
        if (this.tick < l.ends) continue;
        this.leases.delete(id); this.finish(h);
      } else if (this.tick >= l.expires) { this.leases.delete(id); this.log('recovered', h); h.tries--; h.status = 'queued'; this.queue.unshift({ id, ready: this.tick }); }
    }
    for (const w of this.workers) {
      if (!w.up) continue;
      let busy = [...this.leases.values()].filter(l => l.worker === w.id && l.run === w.back).length;
      while (busy < LINES) {
        const i = this.queue.findIndex(q => q.ready <= this.tick); if (i < 0) break;
        const h = this.all[this.queue.splice(i, 1)[0].id]; h.tries++; h.status = 'calling'; busy++;
        this.leases.set(h.id, { worker: w.id, run: w.back, ends: this.tick + 5 + Math.floor(this.chance(h) * 6), expires: this.tick + LEASE }); this.log('call', h, { worker: w.id });
      }
    }
    if (!this.queue.length && !this.leases.size) this.phase = 'done';
  }
  finish(h) {
    const answered = this.chance(h) < .66;
    if (answered) { h.status = 'confirmed'; h.trip = { ...h.plan }; this.log('confirmed', h); }
    else if (h.tries < MAX_TRIES) { h.status = 'queued'; this.log('noanswer', h); this.queue.push({ id: h.id, ready: this.tick + 8 }); }
    else { h.status = 'family'; h.why = 'No answer after 3 calls'; this.log('handover', h); }
  }
  // Recomputed from the journal and the plans, not from the counters above.
  audit() {
    const done = new Set(); let again = 0;
    for (const e of this.journal) { if (e.type === 'call' && done.has(e.id)) again++; if (e.type === 'confirmed' || e.type === 'handover') done.add(e.id); }
    const missed = this.hit.filter(h => h.plan && !done.has(h.id)).length;
    const sold = {}; for (const h of this.hit) if (h.plan) sold[h.plan.id] = (sold[h.plan.id] || 0) + h.size;
    const oversold = this.options.filter(o => (sold[o.id] || 0) > o.seats).length;
    const overfull = this.cars.filter(c => c.who.reduce((n, p) => n + p.size, 0) > CAR_SEATS).length;
    return { missed, again, oversold, overfull, recovered: this.journal.filter(e => e.type === 'recovered').length, calls: this.journal.filter(e => e.type === 'call').length };
  }
}
const clock = m => { const d = 26 + Math.floor(m / 1440), x = ((m % 1440) + 1440) % 1440, h = Math.floor(x / 60); return `${d} Dec, ${h % 12 || 12}:${String(Math.floor(x % 60)).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`; };
export { NOW, DEADLINE, VENUE, CITIES, VIA, OPTIONS, CAR_SEATS, flights, makeWedding, Replan, clock };
