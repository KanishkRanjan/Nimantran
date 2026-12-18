import { allocate, packCars } from '../web/plan.js';
import { TEMPLATE_NAMES, DEFAULT_TEMPLATE, render } from '../aws/src/templates/index.js';

export class Problem extends Error { constructor(status, message) { super(message); this.status = status; } }
const bad = m => { throw new Problem(400, m); };
const MAX_HOUSEHOLDS = 800, MODES = ['flight', 'train', 'bus', 'road'], DROPS = ['Airport', 'Station', 'Bus stand', 'Gate'];
export const SESSION_TYPES = ['arrival', 'daytime', 'evening', 'main', 'closing'], ROLES = ['lead', 'coordinator', 'helper'], MAX_SESSIONS = 12, MAX_HOSTS = 6;
const MINUTES_IN_YEAR = 525600;

export const newId = (n = 12) => { const a = 'abcdefghjkmnpqrstuvwxyz23456789', out = []; while (out.length < n) for (const b of crypto.getRandomValues(new Uint8Array(n))) if (b < 248 && out.length < n) out.push(a[b % 31]); return out.join(''); };
export const hash = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');

const text = (v, name, max, need = true) => { const s = typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : ''; if (!s && need) bad(`Add ${name}.`); if (s.length > max) bad(`Keep ${name} under ${max} characters.`); return s; };
const whole = (v, name, lo, hi) => { const n = Number(v); if (!Number.isInteger(n) || n < lo || n > hi) bad(`${name} must be a whole number from ${lo} to ${hi}.`); return n; };
const pick = (v, list, name) => list.includes(v) ? v : bad(`Choose ${name}.`);
const time = (v, name) => { if (typeof v !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(v) || Number.isNaN(mins(v))) bad(`Add ${name}.`); return v; };
const phone = v => { let d = String(v ?? '').replace(/\D/g, ''); if (!d) return ''; if (d.length === 11 && d[0] === '0') d = d.slice(1); if (d.length === 10) d = '91' + d; if (d.length < 8 || d.length > 15) bad('Check the phone number.'); return d; };
// All times in the app are Indian time.
export const mins = s => Date.parse(s + ':00+05:30') / 60000;
export const lastStart = meta => Math.max(...meta.sessions.map(x => mins(x.start)));
export const tripKey = t => t && t.mode !== 'road' && t.number ? `${t.mode}|${t.number}|${t.dep.slice(0, 10)}` : null;

const keptId = (id, old) => typeof id === 'string' && old.some(x => x.id === id) ? id : newId(6);
const list = (v, name, max) => Array.isArray(v) && v.length && v.length <= max ? v : bad(`Add between 1 and ${max} ${name}.`);
function sessions(v, old = []) {
  return list(v, 'sessions', MAX_SESSIONS).map(x => x && typeof x === 'object' ? x : {}).map(x => ({ id: keptId(x.id, old), type: pick(x.type, SESSION_TYPES, 'what each session is'), name: text(x.name, 'the session name', 60, false), start: time(x.start, 'when each session starts'), place: text(x.place, 'where each session is', 120, false) }))
    .sort((a, b) => mins(a.start) - mins(b.start));
}
function hosts(v, old = []) {
  return list(v, 'hosts', MAX_HOSTS).map(x => x && typeof x === 'object' ? x : {}).map(x => ({ id: keptId(x.id, old), name: text(x.name, 'each host’s name', 60), phone: phone(x.phone), role: pick(x.role || 'lead', ROLES, 'each host’s role') }));
}

function trip(t) {
  if (!t) return null;
  const mode = pick(t.mode, MODES, 'how they are travelling');
  const out = { mode, number: mode === 'road' ? '' : text(t.number, 'the flight or train number', 24, mode === 'flight' || mode === 'train').toUpperCase().replace(/[\s-]+/g, ''), dep: time(t.dep, 'when they leave'), arr: time(t.arr, 'when they arrive'), drop: mode === 'road' ? 'Gate' : pick(t.drop, DROPS, 'where they arrive') };
  if (mins(out.arr) <= mins(out.dep)) bad('The arrival has to be after the departure.');
  return out;
}

export class Book {
  constructor(store, now = () => Date.now()) { this.store = store; this.now = now; }
  get meta() { return this.store.get('meta'); }
  guests() { return this.store.list('g:'); }
  replans() { return this.store.list('r:'); }
  guest(id) { return this.store.get('g:' + id) || (() => { throw new Problem(404, 'That guest isn’t in the book any more.'); })(); }
  replan(id) { return this.store.get('r:' + id) || (() => { throw new Problem(404, 'That plan isn’t here any more.'); })(); }
  save(g) { this.store.put('g:' + g.id, g); }

  details(d, old = {}) {
    const m = { template: pick(d.template || old.template || DEFAULT_TEMPLATE, TEMPLATE_NAMES, 'a kind of event'), title: text(d.title, 'the event name', 80), venue: text(d.venue, 'the venue', 120), city: text(d.city, 'the city', 60), lang: pick(d.lang, ['hi', 'en'], 'a language'), sessions: sessions(d.sessions, old.sessions), hosts: hosts(d.hosts, old.hosts) };
    m.start = m.sessions[0].start;
    if (lastStart(m) > this.now() / 60000 + 3 * MINUTES_IN_YEAR) bad('Choose dates within the next three years.');
    const moved = m.sessions.filter(x => !old.sessions?.some(o => o.start === x.start));
    if (moved.some(x => mins(x.start) < this.now() / 60000)) bad('Choose session times that haven’t passed.');
    return m;
  }
  create(d, id, keyHash) {
    if (this.meta) throw new Problem(409, 'Try again.');
    this.store.put('meta', { ...this.details(d), id, keyHash, created: this.now() });
  }
  wording() { return { hi: render(this.meta, 'hi'), en: render(this.meta, 'en') }; }
  hostView() {
    const { keyHash, ...event } = this.meta, guests = this.guests(), names = Object.fromEntries(guests.map(g => [g.id, g.name]));
    // Meet people where the new plan brings them, never at a cancelled arrival. Skip anyone already here.
    const arrival = g => g.plan && g.plan.state !== 'confirmed' ? g.plan.option && this.replan(g.plan.replan).options.find(o => o.id === g.plan.option) : g.trip;
    const cars = packCars(guests.filter(g => g.rsvp === 'yes' && !g.arrived).map(g => ({ g, t: arrival(g) })).filter(x => x.t && x.t.drop !== 'Gate').map(({ g, t }) => ({ id: g.id, size: g.size, arr: mins(t.arr), drop: t.drop })));
    return { event, template: this.wording(), guests: guests.map(g => ({ ...g, key: tripKey(g.trip) })), replans: this.replans().sort((a, b) => b.made - a.made).map(r => ({ ...r, used: this.used(r) })), cars: cars.map(c => ({ ...c, who: c.who.map(w => ({ ...w, name: names[w.id] })) })), now: this.now() };
  }
  used(r) { const u = Object.fromEntries(r.options.map(o => [o.id, 0])); for (const g of this.guests()) if (g.plan?.replan === r.id && g.plan.option) u[g.plan.option] += g.size; return u; }

  guestFields(d, old = {}) {
    const g = { ...old, name: text(d.name, 'a name', 80), phone: phone(d.phone), size: whole(d.size, 'The number of people', 1, 30), city: text(d.city, 'the city', 60, false), elder: !!d.elder, rsvp: pick(d.rsvp || 'none', ['none', 'yes', 'no'], 'a reply') };
    this.setTrip(g, g.rsvp === 'yes' ? trip(d.trip) : null); return g;
  }
  // A different journey makes an old replacement plan meaningless. A small correction to the same one, like its arrival time, doesn't.
  // Anyone whose journey was already cancelled and replanned without them goes straight to the family, or nobody would notice.
  setTrip(g, t) {
    const key = tripKey(t), same = key ? key === tripKey(g.trip) : JSON.stringify(g.trip || null) === JSON.stringify(t);
    if (!same || g.rsvp !== 'yes') delete g.plan; g.trip = t;
    if (key && g.rsvp === 'yes' && !g.arrived && !g.plan) { const r = this.replans().filter(x => x.status === 'approved' && x.key === key).sort((a, b) => b.approved - a.approved)[0]; if (r) g.plan = { replan: r.id, option: null, state: 'help', why: 'noseats' }; }
  }

  // If a household grows past what is left on its route, the family has to find it another one.
  refit(g) {
    if (!g.plan?.option) return; const r = this.replan(g.plan.replan), o = r.options.find(x => x.id === g.plan.option);
    const others = this.guests().reduce((n, x) => n + (x.id !== g.id && x.plan?.replan === r.id && x.plan.option === o.id ? x.size : 0), 0);
    if (others + g.size > o.seats) g.plan = { replan: r.id, option: null, state: 'help', why: 'noseats' };
  }

  act(type, d) {
    d = d && typeof d === 'object' ? d : {};
    const actions = {
      'event.save': () => this.store.put('meta', { ...this.meta, ...this.details(d, this.meta) }),
      'guests.add': () => {
        if (!Array.isArray(d.guests) || !d.guests.length) bad('Add at least one guest.');
        const have = this.guests(); if (have.length + d.guests.length > MAX_HOUSEHOLDS) bad(`One book holds up to ${MAX_HOUSEHOLDS} households.`);
        const ready = d.guests.map((x, i) => { try { return this.guestFields(x || {}); } catch (e) { if (d.guests.length > 1 && e.status === 400) bad(`Line ${i + 1}: ${e.message}`); throw e; } });
        ready.forEach((g, i) => this.save({ ...g, id: newId(8), token: newId(20), added: this.now() + i }));
      },
      'guest.save': () => { const g = this.guestFields(d, this.guest(d.id)); this.refit(g); this.save(g); },
      'guest.remove': () => { this.guest(d.id); this.store.delete('g:' + d.id); },
      'guest.sent': () => { const g = this.guest(d.id); if (d.kind === 'plan') { if (!g.plan?.option) throw new Problem(409, 'This guest has no plan to send.'); if (g.plan.state === 'planned') g.plan.state = 'sent'; g.plan.sent = this.now(); g.plan.tries = (g.plan.tries || 0) + 1; } else g.invited = this.now(); this.save(g); },
      'guest.arrived': () => { const g = this.guest(d.id); g.arrived = d.arrived === false ? null : this.now(); this.save(g); },
      'replan.draft': () => {
        const key = text(d.key, 'the cancelled journey', 80);
        if (!Array.isArray(d.options) || !d.options.length || d.options.length > 12) bad('Add between 1 and 12 other ways to travel.');
        const options = d.options.map((o, i) => ({ ...trip(o), id: 'o' + (i + 1), label: text(o.label, 'a name for each route', 60), seats: whole(o.seats, 'Seats', 1, 500), changes: whole(o.changes ?? 0, 'Changes', 0, 5) }));
        const r = { id: newId(8), key, options, status: 'draft', made: this.now() }; this.compute(r);
        if (!r.affected.length) throw new Problem(409, 'Nobody in the book is on that journey.');
        for (const old of this.replans()) if (old.status === 'draft') this.store.delete('r:' + old.id);
        this.store.put('r:' + r.id, r);
      },
      'replan.discard': () => { const r = this.replan(d.id); if (r.status !== 'draft') throw new Problem(409, 'This plan is already approved.'); this.store.delete('r:' + r.id); },
      'replan.approve': () => {
        const r = this.replan(d.id); if (r.status === 'approved') return; // pressing twice is harmless
        const seen = JSON.stringify(r.assign); this.compute(r);
        if (JSON.stringify(r.assign) !== seen) { if (!r.affected.length) this.store.delete('r:' + r.id); else this.store.put('r:' + r.id, r); throw new Problem(409, 'Something changed since you opened this plan. Check the new version, then approve it.'); }
        for (const id of r.affected) { const g = this.guest(id), option = r.assign[id]; g.plan = { replan: r.id, option, state: option ? 'planned' : 'help', why: option ? '' : 'noseats' }; this.save(g); }
        r.status = 'approved'; r.approved = this.now(); this.store.put('r:' + r.id, r);
      },
      'plan.assign': () => {
        const g = this.guest(d.id); if (!g.plan) throw new Problem(409, 'This guest doesn’t need a new plan.');
        const r = this.replan(g.plan.replan), o = r.options.find(x => x.id === d.option) || bad('Choose a route.');
        const free = o.seats - this.used(r)[o.id] + (g.plan.option === o.id ? g.size : 0);
        if (free < g.size) throw new Problem(409, `Only ${free} seats are left on that route.`);
        if (g.plan.option !== o.id || g.plan.state === 'help') { g.plan = { replan: r.id, option: o.id, state: 'planned', why: '' }; this.save(g); }
      },
      'plan.confirm': () => { const g = this.guest(d.id); this.confirm(g, g.plan?.option, 'phone'); }
    };
    if (!Object.hasOwn(actions, type)) bad('Unknown action.');
    actions[type]();
  }
  compute(r) {
    const hit = this.guests().filter(g => g.rsvp === 'yes' && !g.arrived && tripKey(g.trip) === r.key);
    const { assign } = allocate(hit, r.options.map(o => ({ ...o, dep: mins(o.dep), arr: mins(o.arr) })), { now: this.now() / 60000, deadline: mins(this.meta.start) });
    r.affected = hit.map(g => g.id).sort(); r.assign = Object.fromEntries(r.affected.map(id => [id, assign[id]]));
  }
  confirm(g, option, by) {
    if (!g.plan || !g.plan.option || g.plan.option !== option) throw new Problem(409, 'The plan has changed. Check the new one first.');
    if (g.plan.state === 'confirmed') return;
    const o = this.replan(g.plan.replan).options.find(x => x.id === option), { mode, number, dep, arr, drop } = o;
    g.trip = { mode, number, dep, arr, drop }; g.plan = { ...g.plan, state: 'confirmed', by, confirmed: this.now() }; this.save(g);
  }

  byToken(token) { return typeof token === 'string' && token.length === 20 && this.guests().find(g => g.token === token) || (() => { throw new Problem(404, 'This link doesn’t work. Ask the family for a new one.'); })(); }
  guestView(token) {
    const g = this.byToken(token), { title, hosts, venue, city, start, lang, sessions, template } = this.meta;
    let plan = null; if (g.plan) { const o = g.plan.option && this.store.get('r:' + g.plan.replan)?.options.find(x => x.id === g.plan.option); const r = this.store.get('r:' + g.plan.replan); plan = { id: g.plan.replan, state: g.plan.state, cancelled: r ? { mode: r.key.split('|')[0], number: r.key.split('|')[1] } : null, option: o ? { id: o.id, label: o.label, mode: o.mode, number: o.number, dep: o.dep, arr: o.arr, drop: o.drop, changes: o.changes } : null }; }
    const { hi, en } = this.wording(), guestWording = ({ facts, choices, ...shown }) => shown;
    const shown = [...new Set([hosts[0], hosts.find(h => h.phone)].filter(Boolean))].map(({ name, phone, role }) => ({ name, phone, role }));
    return { event: { title, hosts: shown, venue, city, start, lang, sessions, template }, template: { hi: guestWording(hi), en: guestWording(en) }, guest: { name: g.name, size: g.size, city: g.city, elder: g.elder, rsvp: g.rsvp, trip: g.trip, arrived: !!g.arrived }, plan };
  }
  guestAct(token, type, d) {
    d = d && typeof d === 'object' ? d : {};
    const g = this.byToken(token);
    if (type === 'rsvp') {
      g.rsvp = pick(d.rsvp, ['yes', 'no'], 'an answer');
      if (g.rsvp === 'yes') { g.size = whole(d.size, 'The number of people', 1, 30); g.elder = !!d.elder; g.city = text(d.city, 'your city', 60, false); }
      this.setTrip(g, g.rsvp === 'yes' ? trip(d.trip) : null); this.refit(g); g.replied = this.now(); this.save(g);
    } else if (type === 'confirm') {
      // Routes are numbered afresh in every plan, so a page left open on an older plan must not confirm a newer one.
      if (d.plan !== undefined && d.plan !== g.plan?.replan) throw new Problem(409, 'The plan has changed. Check the new one first.');
      this.confirm(g, d.option, 'link');
    }
    else if (type === 'help') { if (!g.plan) throw new Problem(409, 'There is no new plan to change.'); if (g.plan.state !== 'help') { g.plan = { replan: g.plan.replan, option: null, state: 'help', why: 'asked' }; this.save(g); } }
    else if (type === 'arrived') { if (g.rsvp !== 'yes') throw new Problem(409, 'Reply to the invitation first.'); g.arrived ||= this.now(); this.save(g); }
    else bad('Unknown action.');
  }
}
