// The front page simulation: a made-up wedding, a train cancelled by fog, and phone calls.
// Times are minutes from 26 Dec 00:00. The travel rules are the real ones, from plan.js.
import { allocate, packCars, CAR_SEATS } from './plan.js';
const NOW = 9 * 60, DEADLINE = 1440 + 17 * 60, MAX_TRIES = 3, LEASE = 14, RESTART = 26, LINES = 4;
const VENUE = { name: 'Udaipur', lat: 24.58, lon: 73.71 };
const t = (day, h, m = 0) => (day - 26) * 1440 + h * 60 + m;
// `train` is the one that can be cancelled. `other` is how everyone else from that city is coming.
const CITIES = {
  Delhi: { lat: 28.61, lon: 77.21, guests: 96, trainShare: .62, train: [t(26, 19), t(27, 7, 40)], other: ['flight', t(26, 14), t(26, 15, 20)] },
  Mumbai: { lat: 19.08, lon: 72.88, guests: 74, trainShare: 0, other: ['flight', t(26, 13), t(26, 14, 25)] },
  Jaipur: { lat: 26.91, lon: 75.79, guests: 60, trainShare: .6, train: [t(27, 6), t(27, 13)], other: ['road', t(27, 8), t(27, 15)] },
  Amritsar: { lat: 31.63, lon: 74.87, guests: 46, trainShare: 1, train: [t(26, 15), t(27, 11)] },
  Lucknow: { lat: 26.85, lon: 80.95, guests: 36, trainShare: 1, train: [t(26, 16), t(27, 9)] },
  Kolkata: { lat: 22.57, lon: 88.36, guests: 34, trainShare: 0, other: ['flight', t(26, 15), t(26, 17, 50)] },
  Varanasi: { lat: 25.32, lon: 82.97, guests: 30, trainShare: 1, train: [t(26, 14), t(27, 12)] },
  Indore: { lat: 22.72, lon: 75.86, guests: 24, trainShare: 0, other: ['road', t(27, 8), t(27, 14, 30)] }
};
const opt = (id, label, mode, dep, arr, seats, changes = 0, via = null, drop = 'Airport') => ({ id, label, mode, dep, arr, seats, changes, via, drop });
const OPTIONS = {
  Delhi: [opt('d1', 'Later train, another route', 'train', t(26, 22), t(27, 12, 15), 28, 0, null, 'Station'), opt('d2', 'Midday flight tomorrow', 'flight', t(27, 11, 30), t(27, 12, 50), 14), opt('d3', 'Shared car today', 'road', t(26, 11, 30), t(26, 22, 30), 24, 0, null, 'Gate')],
  Jaipur: [opt('j1', 'Later morning train', 'train', t(27, 8, 30), t(27, 15, 20), 18, 0, null, 'Station'), opt('j2', 'Shared car', 'road', t(27, 8, 30), t(27, 15, 30), 24, 0, null, 'Gate')],
  Amritsar: [opt('a1', 'Flight through Mumbai', 'flight', t(26, 16), t(27, 9, 30), 18, 1, 'Mumbai'), opt('a2', 'Train to Delhi, then flight', 'train', t(26, 17), t(27, 12, 50), 30, 1, 'Delhi')],
  Lucknow: [opt('l1', 'Flight through Mumbai', 'flight', t(26, 18), t(27, 9, 30), 16, 1, 'Mumbai'), opt('l2', 'Train to Jaipur, then car', 'train', t(26, 20), t(27, 14), 22, 1, 'Jaipur', 'Gate')],
  Varanasi: [opt('v1', 'Flight through Mumbai', 'flight', t(26, 17), t(27, 9), 14, 1, 'Mumbai'), opt('v2', 'Train to Jaipur, then car', 'train', t(26, 17, 30), t(27, 14, 30), 18, 1, 'Jaipur', 'Gate')]
};
const FIRST = 'Asha Rohan Sunita Vikram Neha Imran Kavita Arjun Farah Manoj Pooja Dev Leela Sameer Anita Joseph Ritu Harpreet Nisha Gopal'.split(' ');
const LAST = 'Mehta Verma Iyer Khan Reddy Bose Gupta Singh Nair Das Joshi Rao Kapoor Pillai Jain Thomas Saxena Gill Mishra Shetty'.split(' ');

function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let x = Math.imul(seed ^ seed >>> 15, 1 | seed); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; }; }

function makeWedding(seed = 27) {
  const r = rng(seed), list = [], used = new Set(); let id = 0;
  for (const [city, c] of Object.entries(CITIES)) {
    let left = c.guests, trainLeft = Math.round(c.guests * c.trainShare);
    while (left > 0) {
      const size = Math.min(left, trainLeft > 0 ? trainLeft : left, 1 + Math.floor(r() * 5)), onTrain = trainLeft > 0;
      let name; do { name = FIRST[Math.floor(r() * 20)] + ' ' + LAST[Math.floor(r() * 20)]; } while (used.has(name)); used.add(name);
      const leg = onTrain ? ['train', ...c.train] : c.other;
      list.push({ id: id++, name, city, size, elder: r() < .34, train: onTrain ? city : null, trip: { mode: leg[0], dep: leg[1], arr: leg[2], via: null, label: leg[0] }, status: 'ontrack', tries: 0 });
      left -= size; if (onTrain) trainLeft -= size;
    }
  }
  return list;
}
// Trains are named by the city they leave from, so no real train number appears in the example.
const trains = Object.keys(CITIES).filter(city => CITIES[city].train);

class Replan {
  constructor(households, train, seed = 5) {
    this.all = households; this.city = train; this.seed = seed; this.tick = 0; this.journal = []; this.phase = 'planned';
    this.hit = households.filter(h => h.train === train);
    this.options = OPTIONS[train];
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
export { NOW, DEADLINE, VENUE, CITIES, CAR_SEATS, trains, makeWedding, Replan, clock };
