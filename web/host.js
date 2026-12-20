import { $, esc, count, call, extras, toast, when, stamp, copy, values } from './common.js';
import { fogCheck, CHECKED } from './fog.js';
import { follow, batched, headline } from './live.js';
import { urgent, notify, canBuzz } from './arrive.js';
import { waitingDraft, draftBanner } from './drafts.js';
import { pickupsCard } from './pickups-card.js';
import { weatherSlot } from './weather-card.js';
const id = location.pathname.split('/')[2], app = $('#app'), dialog = $('#dialog'), store = 'nimantran:' + id;
let key = location.hash.slice(1), S, tab = 'guests', find = '', show = 'all', last = '', fresh = false;
try { if (key) localStorage.setItem(store, key); else key = localStorage.getItem(store) || ''; fresh = sessionStorage.getItem('nimantran:new') === id; } catch {}
const link = () => `${location.origin}/e/${id}#${key}`, guestLink = g => `${location.origin}/g/${id}#${g.token}`;
const people = l => l.reduce((n, g) => n + g.size, 0), HOUR = 3600000;
const MODES = { flight: 'Flight', train: 'Train', bus: 'Bus', road: 'By road' };
const look = () => S.template.en, fill = (line, v) => line.replace(/\{(\w+)\}/g, (all, k) => v[k] ?? all);
const sessionName = s => s.name || look().sessions[s.type], lead = w => w.hosts[0].name;
const schedule = () => `<ul class="sessions">${look().schedule.map(s => `<li><b>${esc(s.label)}</b> ${when(s.start)}${s.place ? `, ${esc(s.place)}` : ''}</li>`).join('')}</ul>`;
const tripName = t => !t ? '' : t.mode === 'road' ? 'By road' : `${MODES[t.mode]} ${t.number}`.trim();
const keyName = k => { const [m, n, d] = k.split('|'); return `${MODES[m].toLowerCase()} ${n} on ${when(d + 'T12:00', 'en', { day: 'numeric', month: 'short' })}`; };
const replanOf = g => g.plan && S.replans.find(r => r.id === g.plan.replan), optionOf = g => g.plan?.option && replanOf(g)?.options.find(o => o.id === g.plan.option);

// What the railways' fog list says about a journey. Nothing on the list never means the train is running.
const CHECK = 'Check on NTES or call 139', CHECKED_ON = when(CHECKED + 'T12:00', 'en', { day: 'numeric', month: 'long', year: 'numeric' });
const fogSays = f => f.status === 'cancelled' ? `Train ${f.number} is on the railways’ fog cancellation list for this date. ${CHECK}, then plan another way.`
  : f.status === 'shortened' ? `Train ${f.number} won’t run from ${f.cut} on this date. Check that your guests’ stops are still covered.`
  : `Train ${f.number} may be ${f.kind === 'shortened' ? 'cut short' : 'cancelled'} for fog. It depends on the day it leaves its first station. ${CHECK}.`;
const fogNote = t => { const f = fogCheck(t); return f ? `<small class="st bad">${esc(fogSays(f))}</small>` : ''; };
// Journeys with a warning that nobody has dealt with yet.
const fogTrips = () => { const m = new Map(); for (const g of S.guests) if (g.rsvp === 'yes' && g.key && !g.arrived && !(g.plan && g.plan.state !== 'confirmed') && Date.parse(g.trip.dep + ':00+05:30') > S.now) { const f = m.get(g.key)?.f || fogCheck(g.trip); if (f) m.set(g.key, { f, all: [...(m.get(g.key)?.all || []), g] }); } return [...m]; };

function status(g) {
  if (g.arrived) return ['Reached', 'good'];
  if (g.plan) { const p = g.plan; if (p.state === 'help') return [p.why === 'asked' ? 'Asked for help' : 'No seat found', 'bad', 1]; if (p.state === 'planned') return ['New plan to send', 'bad', 1]; if (p.state === 'sent') return S.now - p.sent > 2 * HOUR ? ['No answer, ring them', 'bad', 1] : ['Waiting for a reply', 'calm']; return ['New plan confirmed', 'good']; }
  if (g.rsvp === 'yes') return g.trip ? ['Coming', 'good'] : ['Coming, no travel yet', 'calm']; if (g.rsvp === 'no') return ['Not coming', 'calm']; return g.invited ? ['Invited', 'calm'] : ['Not invited yet', 'calm'];
}
async function load(quiet) {
  try { set(await call('/api/e/' + id, key)); } catch (e) { if (quiet && S) return; app.innerHTML = `<div class="empty"><h3>${e.status === 404 ? 'This book won’t open.' : 'Can’t reach the book.'}</h3><p>${esc(e.message)}</p><a class="btn solid" href="${e.status === 404 ? '/' : location.pathname}">${e.status === 404 ? 'Go to the front page' : 'Try again'}</a></div>`; }
}
const act = async (type, data) => { const v = await call('/api/e/' + id, key, { type, data }); if (!v.deleted) set(v); return v; };
const quick = async (type, data, done) => { try { await act(type, data); if (done) toast(done); return true; } catch (e) { toast(e.message); if (e.status === 409) load(true); return false; } };
function set(v) { S = v; const now = JSON.stringify([v.event, v.guests, v.replans]); if (now === last) return; last = now; render(); }

function render() {
  const w = S.event, yes = S.guests.filter(g => g.rsvp === 'yes'), days = Math.round((Date.parse(w.start.slice(0, 10)) - Date.parse(stamp(S.now).slice(0, 10))) / 86400000), past = Date.parse(w.start + ':00+05:30') < S.now, focus = document.activeElement?.id, pos = document.activeElement?.selectionStart;
  document.title = `${w.title} | Nimantran`; $('#copykey').hidden = $('#settings').hidden = false;
  const open = S.replans.filter(r => r.status === 'approved').map(r => ({ r, all: S.guests.filter(g => g.plan?.replan === r.id) })).filter(x => x.all.some(g => g.plan.state !== 'confirmed'));
  app.innerHTML = `<div class="who"><div><h1>${esc(w.title)}</h1><p>${esc(look().label)}. ${esc(w.venue)}, ${esc(w.city)}. ${when(w.start)}</p>${schedule()}</div><div class="when"><b>${past ? esc(look().words.countdownDone) : days > 1 ? `${days} days to go` : days === 1 ? 'Tomorrow!' : 'Today!'}</b><p>${people(yes)} coming, ${people(S.guests.filter(g => g.arrived))} reached</p></div></div>
  ${fresh ? `<div class="welcome"><div><b>Save your family link now.</b><p>It’s the only way back into this book, and there’s no password to reset. Share it only with people who are helping.</p></div><button class="btn solid" type="button" data-do="savelink">Copy family link</button></div>` : ''}
  ${open.map(({ r, all }) => { const ok = people(all.filter(g => g.plan.state === 'confirmed')), n = people(all), todo = all.filter(g => status(g)[2]); return `<section class="trouble"><div class="line"><h2>${ok} of ${n} guests from ${esc(keyName(r.key))} have confirmed a new way.</h2>${todo.length ? `<button class="btn gold" type="button" data-do="todo">See ${count(todo.length, 'household')} to contact</button>` : '<p>Everyone has been messaged. Waiting for replies.</p>'}</div><div class="prog"><i style="width:${n ? ok / n * 100 : 0}%"></i></div></section>`; }).join('')}<div id="boards"></div>
  ${draftBanner(waitingDraft(S.replans), S.guests, keyName)}
  ${fogTrips().map(([k, { f, all }]) => `<section class="welcome fogwarn"><div><h2>Fog warning: ${count(all.length, 'household')}, ${people(all)} people</h2><p>${esc(fogSays(f))} They leave ${when(all[0].trip.dep)}. <a href="${esc(f.source)}" target="_blank" rel="noopener">Where this is reported</a></p></div><button class="btn solid" type="button" data-do="cancel" data-key="${esc(k)}">Plan another way</button></section>`).join('')}
  <div class="tabs" role="tablist">${[['guests', 'Guests'], ['travel', 'Travel'], ['cars', 'Pickups']].map(([k, n]) => `<button type="button" role="tab" id="tab-${k}" aria-controls="view" aria-selected="${tab === k}" data-tab="${k}">${n}</button>`).join('')}</div><div id="view" role="tabpanel" aria-labelledby="tab-${tab}">${views[tab]()}</div>`;
  outreach(open); if (tab === 'cars') loadDesk();
  if (focus) { const el = document.getElementById(focus); if (el && el !== document.activeElement) { el.focus(); if (pos != null && el.setSelectionRange) el.setSelectionRange(pos, pos); } }
}
// Live outreach boards, AWS version only. They outlive a redraw of the page, so a running board never blinks.
async function loadDesk() {
  const slot = $('#deskslot'); if (!slot || !(await extras()).aws) return;
  try { const r = await call(`/api/e/${id}/pickups`, key), names = Object.fromEntries(S.guests.map(g => [g.id, g.name])), now = $('#deskslot'); if (now) now.innerHTML = pickupsCard({ ...r, names }); } catch {}
}
let weather = null;
const boards = new Map();
async function outreach(open) {
  const slot = $('#boards'); slot.append(...[...boards.values()].map(b => b.el)); for (const b of boards.values()) b.draw();
  const fresh = open.filter(({ r }) => !boards.has(r.id)); if (!fresh.length || !(await extras()).aws) return;
  const { board } = await import('./outreach.js'); for (const { r } of fresh) if (!boards.has(r.id)) { const b = board(id, key, r.id, { book: () => S, changed: () => { if (!dialog.open) load(true); }, contact, title: keyName(r.key) }); boards.set(r.id, b); $('#boards').append(b.el); }
}
const contact = g => { const p = g.plan; if (p && ['planned', 'sent'].includes(p.state)) return `<button class="btn small ${p.state === 'planned' ? 'solid' : 'edge'}" type="button" data-do="send" data-id="${g.id}">${p.state === 'planned' ? 'Send new plan' : 'Send again'}</button>`; if (p?.state === 'help') return `<button class="btn small solid" type="button" data-do="assign" data-id="${g.id}">Find a route</button>`; if (g.rsvp === 'none' || (g.rsvp === 'yes' && !g.trip)) return `<button class="btn small ${g.invited ? 'edge' : 'solid'}" type="button" data-do="send" data-id="${g.id}">${g.invited ? 'Remind' : 'Send invitation'}</button>`; return ''; };
const views = {
  guests() {
    const tools = `<div class="tools"><button class="btn small solid" type="button" data-do="add">Add a household</button><button class="btn small edge" type="button" data-do="import">Paste a list</button>${S.guests.length ? `<label class="sr" for="find">Find a guest</label><input class="push" id="find" type="search" placeholder="Find a name or city" value="${esc(find)}"><label class="sr" for="show">Show</label><select id="show">${[['all', 'Everyone'], ['todo', 'Needs you'], ['yes', 'Coming'], ['none', 'No reply'], ['no', 'Not coming'], ['here', 'Reached']].map(([k, n]) => `<option value="${k}" ${k === show ? 'selected' : ''}>${n}</option>`).join('')}</select>` : ''}</div>`;
    if (!S.guests.length) return tools + `<div class="khata"><div class="empty"><h3>The first page is blank.</h3><p>Add the households you’re inviting. Each one gets its own link, and their replies appear here.</p></div></div>`;
    const q = find.trim().toLowerCase(), list = S.guests.filter(g => (!q || `${g.name} ${g.city} ${g.trip?.number || ''}`.toLowerCase().includes(q)) && ({ all: true, todo: status(g)[2], here: g.arrived }[show] ?? g.rsvp === show)).sort((a, b) => (status(b)[2] || 0) - (status(a)[2] || 0) || a.added - b.added);
    return tools + (list.length ? `<ul class="khata">${list.map(g => { const [s, c] = status(g), o = optionOf(g); return `<li><div><b>${esc(g.name)}</b><small>${count(g.size, 'person').replace('persons', 'people')}${g.city ? ', ' + esc(g.city) : ''}${g.elder ? ', older guest' : ''}</small></div><div class="mid">${o && g.plan.state !== 'confirmed' ? `${esc(o.label)}<small>New arrival ${when(o.arr)}</small>` : g.trip ? `${esc(tripName(g.trip))}<small>${g.plan?.state === 'help' ? 'Cancelled' : `Arrives ${when(g.trip.arr)}`}</small>` : ''}</div><span class="st ${c}">${s}</span><div class="do">${contact(g)}<button class="btn small edge" type="button" data-do="open" data-id="${g.id}" aria-label="Open ${esc(g.name)}">Open</button></div></li>`; }).join('')}</ul>` : `<div class="khata"><div class="empty"><h3>Nobody matches.</h3><p>Try another name, or show everyone.</p></div></div>`);
  },
  travel() {
    const trips = new Map(); for (const g of S.guests) if (g.rsvp === 'yes' && g.trip && !g.arrived) { const k = g.key || 'road'; if (!trips.has(k)) trips.set(k, []); trips.get(k).push(g); }
    if (!trips.size) return `<div class="tools"></div><div class="khata"><div class="empty"><h3>No journeys yet.</h3><p>When guests say how they’re coming, every flight, train and bus is grouped here.</p></div></div>`;
    return `<div class="tools"><p>If something is cancelled, choose it here to plan another way for everyone on it. We also compare trains with a fog cancellation list made from news reports on ${CHECKED_ON}. It isn’t complete, so check every train on NTES or call 139.</p></div><ul class="khata">${[...trips].sort((a, b) => (a[0] === 'road') - (b[0] === 'road') || a[1][0].trip.arr.localeCompare(b[1][0].trip.arr)).map(([k, l]) => { const stuck = l.filter(g => g.plan && g.plan.state !== 'confirmed' && replanOf(g)?.key === k); return `<li><div><b>${k === 'road' ? 'By road' : esc(tripName(l[0].trip))}</b><small>${count(l.length, 'household')}, ${people(l)} people</small></div><div class="mid">${k === 'road' ? 'Their own timings' : `Leaves ${when(l[0].trip.dep)}<small>Arrives ${when(l[0].trip.arr)}</small>${stuck.length ? '' : fogNote(l[0].trip)}`}</div><span class="st ${stuck.length ? 'bad' : 'calm'}">${stuck.length ? 'Cancelled' : ''}</span><div class="do">${k === 'road' || stuck.length ? '' : `<button class="btn small edge" type="button" data-do="cancel" data-key="${esc(k)}">It’s cancelled</button>`}</div></li>`; }).join('')}</ul>`;
  },
  cars() {
    const desk = '<div id="deskslot"></div><div class="tools"><button class="btn small edge" type="button" data-do="weather">Weather and cold-night plan</button></div>' + weatherSlot(weather);
    if (!S.cars.length) return desk + `<div class="tools"></div><div class="khata"><div class="empty"><h3>No pickups yet.</h3><p>Guests arriving at the airport, station or bus stand within an hour of each other share a car.</p></div></div>`;
    return desk + `<div class="tools"><p>${count(S.cars.length, 'car')}, up to 6 people each. They update as plans change.</p></div><ul class="khata">${S.cars.map(c => `<li><div><b>Car ${c.no}</b><small>${c.load} people</small></div><div class="mid">${esc(c.from)}<small>From ${when(stamp(c.at * 60000))}</small></div><span>${c.who.map(w => `${esc(w.name)} (${w.size})`).join(', ')}</span><div class="do"></div></li>`).join('')}</ul>`;
  }
};

/* dialogs */
function pop(html, big) { dialog.className = big ? 'big' : ''; dialog.innerHTML = html; if (!dialog.open) dialog.showModal(); dialog.scrollTop = 0; }
const shut = () => dialog.close();
const submit = (fn) => { const f = $('form', dialog); f.addEventListener('submit', async e => { e.preventDefault(); const er = $('.error', f), b = f.querySelector('[type=submit]'); er.textContent = ''; b.disabled = true; try { await fn(f); } catch (x) { er.textContent = x.message; er.scrollIntoView({ block: 'nearest' }); } b.disabled = false; }); return f; };
const foot = (label, extra = '') => `<p class="error" role="alert"></p><div class="actions"><button class="btn solid" type="submit">${label}</button>${extra}<button class="text" type="button" data-do="shut">Close</button></div>`;
const field = (n, label, v = '', a = '') => `<label class="field"><span>${label}</span><input name="${n}" value="${esc(v)}" ${a}></label>`;
const modeSelect = (n, v) => `<label class="field"><span>Travelling by</span><select name="${n}">${Object.entries(MODES).map(([k, l]) => `<option value="${k}" ${k === v ? 'selected' : ''}>${k === 'road' ? 'Road' : l}</option>`).join('')}</select></label>`;
const dropSelect = (n, v) => `<label class="field" data-road><span>Arrives at</span><select name="${n}">${['Airport', 'Station', 'Bus stand', 'Gate'].map(k => `<option ${k === v ? 'selected' : ''}>${k}</option>`).join('')}</select></label>`;
const DROP = { flight: 'Airport', train: 'Station', bus: 'Bus stand', road: 'Gate' };
function roadish(box, p = '') { const m = $(`[name="${p}mode"]`, box), go = () => box.querySelectorAll('[data-road]').forEach(x => x.hidden = m.value === 'road'); m.addEventListener('change', () => { $(`[name="${p}drop"]`, box).value = DROP[m.value]; go(); }); go(); }

function guestForm(g) {
  const t = g?.trip || { mode: 'train', drop: 'Station' };
  pop(`<form novalidate><h2>${g ? esc(g.name) : 'Add a household'}</h2><div class="grid2">${field('name', 'Name', g?.name, 'maxlength="80" placeholder="Gupta family"')}${field('phone', 'WhatsApp number', g?.phone && '+' + g.phone, 'type="tel" maxlength="20"')}</div><div class="grid2">${field('size', 'People', g?.size ?? 2, 'type="number" min="1" max="30"')}${field('city', 'Coming from', g?.city, 'maxlength="60"')}</div><label class="check"><input type="checkbox" name="elder" ${g?.elder ? 'checked' : ''}>An older guest is in this group</label>
  <label class="field"><span>Reply</span><select name="rsvp"><option value="none">No reply yet</option><option value="yes" ${g?.rsvp === 'yes' ? 'selected' : ''}>Coming</option><option value="no" ${g?.rsvp === 'no' ? 'selected' : ''}>Not coming</option></select></label>
  <div class="opt" id="trip"><label class="check"><input type="checkbox" name="hastrip" ${g?.trip ? 'checked' : ''}>I know how they’re travelling</label><div id="tripin"><div class="grid3">${modeSelect('mode', t.mode)}<label class="field" data-road><span>Number</span><input name="number" maxlength="24" value="${esc(t.number)}" placeholder="12963"></label>${dropSelect('drop', t.drop)}</div><div class="grid2">${field('dep', 'Leaves', t.dep, 'type="datetime-local"')}${field('arr', 'Arrives', t.arr, 'type="datetime-local"')}</div></div></div>
  ${g?.plan && g.plan.state !== 'confirmed' ? `<div class="opt"><b>${esc(status(g)[0])}</b>${optionOf(g) ? `<p>${esc(optionOf(g).label)}, arriving ${when(optionOf(g).arr)}</p><button class="btn small edge" type="button" data-do="phoneok" data-id="${g.id}">They confirmed by phone</button>` : ''}<button class="btn small edge" type="button" data-do="assign" data-id="${g.id}">Choose a different route</button></div>` : ''}
  ${g ? `<div class="opt" id="welcome" hidden><b>At the venue</b><p>Shown to them when they reach the gate.</p><div class="grid2">${field('table', 'Table', '', 'maxlength="40"')}${field('room', 'Room', '', 'maxlength="40"')}</div><label class="check"><input type="checkbox" name="vip">Alert us when they arrive (VIP)</label><button class="btn small edge" type="button" data-do="walk" data-id="${g.id}" hidden>Walk them to the gate (simulated)</button></div>` : ''}
  ${foot(g ? 'Save' : 'Add to the book', g ? `<button class="btn edge" type="button" data-do="copyguest" data-id="${g.id}">Copy their link</button>${g.rsvp === 'yes' ? `<button class="btn edge" type="button" data-do="reached" data-id="${g.id}">${g.arrived ? 'Not here yet' : 'Mark as reached'}</button>` : ''}` : '')}${g ? `<div class="danger"><button class="text" type="button" data-do="remove" data-id="${g.id}">Remove from the book</button></div>` : ''}</form>`);
  const f = submit(async f => { const d = values(f); await act(g ? 'guest.save' : 'guests.add', g ? { ...shape(d), id: g.id } : { guests: [shape(d)] }); if (g) await keepWelcome(g, d); shut(); toast(g ? 'Saved' : 'Added to the book'); });
  if (g) fillWelcome(f, g);
  const go = () => { $('#trip').hidden = f.elements.rsvp.value !== 'yes'; $('#tripin').hidden = !f.elements.hastrip.checked; }; f.addEventListener('change', go); go(); roadish(f);
}
const arrivals = (data) => call(`/api/e/${id}/arrivals`, key, data);
const welcomeOf = d => ({ table: d.table || null, room: d.room || null, vip: !!d.vip });
let welcomeWas = null;
async function fillWelcome(f, g) {
  const can = await extras(); if (!can.aws) return; welcomeWas = null;
  let all; try { all = (await arrivals()).guests; } catch { return; }
  const a = all[g.id] || {}, box = $('#welcome'); if (!box || !f.isConnected) return;
  f.elements.table.value = a.table ?? ''; f.elements.room.value = a.room ?? ''; f.elements.vip.checked = !!a.vip; welcomeWas = JSON.stringify(welcomeOf(values(f)));
  $('[data-do=walk]', box).hidden = !(can.arrivals && g.rsvp === 'yes' && !g.arrived); box.hidden = false;
}
async function keepWelcome(g, d) { const now = welcomeOf(d); if (welcomeWas === null || JSON.stringify(now) === welcomeWas) return; await arrivals({ type: 'welcome.put', data: { guestId: g.id, ...now } }); }
const shape = d => ({ name: d.name, phone: d.phone, size: d.size, city: d.city, elder: !!d.elder, rsvp: d.rsvp, trip: d.rsvp === 'yes' && d.hastrip ? { mode: d.mode, number: d.number, dep: d.dep, arr: d.arr, drop: d.drop } : null });

// Reads lines copied from a spreadsheet or typed with commas. Quoted cells may hold commas.
function readList(s) { return s.split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(l => { const c = l.includes('\t') ? l.split('\t') : [...l.matchAll(/("([^"]|"")*"|[^,]*)(,|$)/g)].map(m => m[1]).slice(0, l.endsWith(',') ? undefined : -1 || undefined); return c.map(x => x.trim().replace(/^"|"$/g, '').replace(/""/g, '"')); }).filter((c, i) => !(i === 0 && /^(name|guest|household)/i.test(c[0]))).map(([name, size, phone, city]) => ({ name, size: size || 1, phone: phone || '', city: city || '', rsvp: 'none' })); }
function importForm() { pop(`<form novalidate><h2>Paste a list</h2><p>One household per line: name, people, WhatsApp number, city. You can copy these columns straight from Excel or Google Sheets.</p><label class="field"><span>Guest list</span><textarea name="list" rows="9" placeholder="Gupta family, 5, 98xxxxxx10, Delhi&#10;Nani ji, 2, , Jaipur"></textarea></label>${foot('Add everyone')}</form>`); submit(async f => { const guests = readList(f.elements.list.value); await act('guests.add', { guests }); shut(); toast(`Added ${count(guests.length, 'household')}`); }); }

function message(g) {
  const w = S.event, hi = w.lang === 'hi', url = guestLink(g), o = optionOf(g);
  if (g.plan && o) { const k = replanOf(g).key.split('|'); return hi ? `नमस्ते ${g.name},\n\n${k[0] === 'flight' ? 'फ़्लाइट' : k[0] === 'train' ? 'ट्रेन' : 'बस'} ${k[1]} रद्द हो गई है। हमने आपके लिए दूसरा रास्ता देखा है: ${o.label}${o.number ? ` (${o.number})` : ''}, ${when(o.dep, 'hi')} को चलेगी।\n\nकृपया यहाँ बताएँ कि यह ठीक है या नहीं:\n${url}\n\n${lead(w)}` : `Hello ${g.name},\n\n${MODES[k[0]]} ${k[1]} has been cancelled. We’ve found you another way: ${o.label}${o.number ? ` (${o.number})` : ''}, leaving ${when(o.dep)}.\n\nPlease tell us here if this works:\n${url}\n\n${lead(w)}`; }
  return hi ? `नमस्ते ${g.name},\n\n${fill(S.template.hi.words.invite, w)}\n${when(w.start, 'hi', { day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit' })}\n${w.venue}, ${w.city}\n\nकृपया बताएँ कि आप आ रहे हैं या नहीं, और कैसे आ रहे हैं:\n${url}\n\n${lead(w)}` : `Hello ${g.name},\n\n${fill(S.template.en.words.invite, w)}\n${when(w.start, 'en', { day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit' })}\n${w.venue}, ${w.city}\n\nPlease tell us if you’re coming, and how you’ll travel:\n${url}\n\n${lead(w)}`;
}
function sendForm(g) {
  const m = message(g), plan = !!optionOf(g);
  pop(`<div class="inner"><h2>${plan ? 'Send the new plan' : 'Send the invitation'}</h2><label class="field"><span>Message to ${esc(g.name)}</span><textarea id="msg" rows="11">${esc(m)}</textarea></label><p>${g.phone ? 'WhatsApp opens with this message ready. You press send.' : 'There’s no number saved, so WhatsApp will ask who to send it to.'}</p><div class="actions"><button class="btn solid" type="button" id="wa">Open WhatsApp</button><button class="btn edge" type="button" id="cp">Copy message</button><button class="text" type="button" data-do="shut">Close</button></div></div>`);
  const done = async () => { if (await quick('guest.sent', { id: g.id, kind: plan ? 'plan' : 'invite' }, 'Marked as sent')) shut(); };
  $('#wa').onclick = () => { window.open(`https://wa.me/${g.phone || ''}?text=${encodeURIComponent($('#msg').value)}`, '_blank', 'noopener'); done(); };
  $('#cp').onclick = async () => { if (await copy($('#msg').value)) done(); else { $('#msg').select(); toast('Press copy on your keyboard'); } };
}

function optionCard(i, d) { return `<section class="opt" data-opt><header><h3>Route ${i}</h3><button class="text" type="button" data-do="dropopt">Remove</button></header><div class="grid2">${field('label', 'What to call it', '', 'maxlength="60" placeholder="Night train"')}${field('seats', 'Seats you can get', '', 'type="number" min="1" max="500"')}</div><div class="grid3">${modeSelect('mode', 'train')}<label class="field" data-road><span>Number</span><input name="number" maxlength="24"></label>${dropSelect('drop', 'Station')}</div><div class="grid3">${field('dep', 'Leaves', d, 'type="datetime-local"')}${field('arr', 'Arrives', '', 'type="datetime-local"')}${field('changes', 'Changes', 0, 'type="number" min="0" max="5"')}</div></section>`; }
function cancelForm(k) {
  const l = S.guests.filter(g => g.key === k && !g.arrived), dep = stamp(Math.max(S.now + 3 * HOUR, 0)).slice(0, 14) + '00'; let n = 1;
  pop(`<form novalidate><h2>${people(l)} guests are on ${esc(keyName(k))}</h2><p>Add the other ways they could travel and how many seats you can get. Check availability with the airline, railway or driver first. A route must leave at least 2 hours from now.</p><div id="opts" style="display:grid;gap:14px"></div><div><button class="btn small edge" type="button" id="more">Add another route</button></div>${foot('Make the plan')}</form>`, true);
  const box = $('#opts'), add = () => { box.insertAdjacentHTML('beforeend', optionCard(n++, dep)); roadish(box.lastElementChild); }; add(); $('#more').onclick = add;
  submit(async () => { const options = [...box.children].map(c => Object.fromEntries([...c.querySelectorAll('input,select')].map(x => [x.name, x.value]))); await act('replan.draft', { key: k, options }); review(); });
}
function review(note) {
  const r = S.replans.find(x => x.status === 'draft'); if (!r) { shut(); return; } const G = r.affected.map(x => S.guests.find(g => g.id === x)).filter(Boolean), lost = G.filter(g => !r.assign[g.id]);
  pop(`<form novalidate><h2>${lost.length ? `${people(G) - people(lost)} of ${people(G)} guests have a seat` : `All ${people(G)} guests have a seat`}</h2>${r.options.map(o => { const l = G.filter(g => r.assign[g.id] === o.id); return `<div><h3>${esc(o.label)}: ${people(l)} of ${o.seats} seats</h3><p>Arrives ${when(o.arr)}</p>${fogNote(o)}${l.length ? `<ul class="assign">${l.map(g => `<li>${esc(g.name)}<span>${g.size}${g.elder ? ', older guest' : ''}</span></li>`).join('')}</ul>` : ''}</div>`; }).join('')}${lost.length ? `<div><h3 class="st bad">No seat found</h3><p>No route both had room for the whole household and suited them. They’ll be marked for you to sort out.</p><ul class="assign">${lost.map(g => `<li>${esc(g.name)}<span>${g.size}${g.elder ? ', older guest' : ''}</span></li>`).join('')}</ul></div>` : ''}<p>Nothing is sent when you approve. You’ll send each household its plan next.</p><p class="error" role="alert">${esc(note || '')}</p><div class="actions"><button class="btn solid" type="submit">Approve this plan</button><button class="text" type="button" id="toss">Discard it</button></div></form>`, true);
  $('#toss').onclick = async () => { await quick('replan.discard', { id: r.id }); shut(); };
  submit(async () => { try { await act('replan.approve', { id: r.id }); shut(); tab = 'guests'; show = 'todo'; find = ''; render(); toast('Approved. Now send each household its plan.'); } catch (e) { if (e.status === 409) { await load(true); review(e.message); } else throw e; } });
}
function assignForm(g) { const r = replanOf(g); pop(`<form novalidate><h2>Choose a route for ${esc(g.name)}</h2><p>${count(g.size, 'person').replace('persons', 'people')}${g.elder ? ', including an older guest' : ''}. This skips the usual rules, so check that the journey suits them.</p><fieldset class="assign"><legend class="sr">Route</legend>${r.options.map(o => { const free = o.seats - r.used[o.id] + (g.plan.option === o.id ? g.size : 0); return `<label class="check"><input type="radio" name="option" value="${o.id}" ${free < g.size ? 'disabled' : ''}>${esc(o.label)}, arrives ${when(o.arr)}, ${free} free</label>`; }).join('')}</fieldset><p>If none of these work, ring them, then change their travel under Open.</p>${foot('Give them these seats')}</form>`); submit(async f => { await act('plan.assign', { id: g.id, option: values(f).option }); shut(); toast('Done. Send them the new plan.'); }); }
const sessionRow = (s = {}) => `<section class="opt" data-session><input type="hidden" name="id" value="${esc(s.id)}"><header><h3>${esc(s.type ? sessionName(s) : 'New session')}</h3><button class="text" type="button" data-do="dropsession">Remove</button></header><div class="grid2"><label class="field"><span>What it is</span><select name="type">${Object.entries(look().sessions).map(([k, n]) => `<option value="${k}" ${k === (s.type || 'main') ? 'selected' : ''}>${n}</option>`).join('')}</select></label>${field('name', 'Its own name (optional)', s.name, 'maxlength="60"')}${field('start', 'Starts', s.start, 'type="datetime-local"')}${field('place', 'Place, if not the venue', s.place, 'maxlength="120"')}</div></section>`;
const hostRow = (h = {}) => `<section class="opt" data-host><input type="hidden" name="id" value="${esc(h.id)}"><header><h3>${esc(h.name || 'New host')}</h3><button class="text" type="button" data-do="drophost">Remove</button></header><div class="grid3">${field('name', 'Name', h.name, 'maxlength="60"')}${field('phone', 'Phone for guests to ring', h.phone && '+' + h.phone, 'type="tel" maxlength="20"')}<label class="field"><span>Role</span><select name="role">${Object.entries(look().roles).map(([k, n]) => `<option value="${k}" ${k === (h.role || 'lead') ? 'selected' : ''}>${n}</option>`).join('')}</select></label></div></section>`;
const rows = (box, sel) => [...box.querySelectorAll(sel)].map(c => Object.fromEntries([...c.querySelectorAll('input,select')].map(x => [x.name, x.value])));
function settings() {
  const w = S.event;
  pop(`<form novalidate><h2>Settings</h2><div class="grid2">${field('title', 'Name of the event', w.title, 'maxlength="80"')}${field('venue', 'Venue', w.venue, 'maxlength="120"')}${field('city', 'City', w.city, 'maxlength="60"')}<label class="field"><span>Kind of event</span><select name="template">${look().choices.map(c => `<option value="${c.name}" ${c.name === w.template ? 'selected' : ''}>${esc(c.label)}</option>`).join('')}</select><small>Changes the wording and session names everywhere. Nothing else changes.</small></label><label class="field"><span>Invitation language</span><select name="lang"><option value="hi">हिन्दी</option><option value="en" ${w.lang === 'en' ? 'selected' : ''}>English</option></select></label></div><h3>Sessions</h3><p>Every travel plan has to arrive before the first one.</p><div id="sessions" style="display:grid;gap:14px">${w.sessions.map(sessionRow).join('')}</div><div><button class="btn small edge" type="button" data-do="addsession">Add a session</button></div><h3>Hosts</h3><div id="hosts" style="display:grid;gap:14px">${w.hosts.map(hostRow).join('')}</div><div><button class="btn small edge" type="button" data-do="addhost">Add a host</button></div>${foot('Save')}<div class="danger"><p>Erasing removes every guest and reply for good. All invitation links stop working.</p><button class="text" type="button" data-do="erase">Erase this book</button></div></form>`, true);
  submit(async f => { const { title, venue, city, lang, template } = values(f); await act('event.save', { title, venue, city, lang, template, sessions: rows($('#sessions'), '[data-session]'), hosts: rows($('#hosts'), '[data-host]') }); shut(); toast('Saved'); });
}

const G = e => S.guests.find(g => g.id === e.dataset.id);
const doing = {
  async weather(b) { b.disabled = true; try { weather = await call(`/api/e/${id}/weather`, key, {}); $('#weatherslot').outerHTML = weatherSlot(weather); } catch (e) { toast(e.message); } b.disabled = false; },
  add: () => guestForm(), import: importForm, open: e => guestForm(G(e)), shut, send: e => sendForm(G(e)), assign: e => assignForm(G(e)), cancel: e => waitingDraft(S.replans) ? review() : cancelForm(e.dataset.key), review: () => review(), dropopt: e => { if ($('#opts').children.length > 1) e.closest('[data-opt]').remove(); },
  addsession: () => $('#sessions').insertAdjacentHTML('beforeend', sessionRow()), addhost: () => $('#hosts').insertAdjacentHTML('beforeend', hostRow()),
  dropsession: e => { if ($('#sessions').children.length > 1) e.closest('[data-session]').remove(); }, drophost: e => { if ($('#hosts').children.length > 1) e.closest('[data-host]').remove(); },
  todo: () => { tab = 'guests'; show = 'todo'; find = ''; render(); $('.tabs').scrollIntoView(); },
  savelink: async () => { if (await copy(link())) { toast('Family link copied. Save it somewhere safe.'); fresh = false; try { sessionStorage.removeItem('nimantran:new'); } catch {} render(); } else prompt('Copy this link and keep it safe:', link()); },
  copyguest: async e => { const l = guestLink(G(e)); if (await copy(l)) toast('Their link is copied'); else prompt('Copy their link:', l); },
  walk: async e => { const g = G(e); e.disabled = true; toast('Walking them to the gate. This is simulated.'); try { await arrivals({ type: 'walk.demo', data: { guestId: g.id } }); shut(); } catch (x) { toast(x.message); e.disabled = false; } },
  reached: async e => { const g = G(e); if (await quick('guest.arrived', { id: g.id, arrived: !g.arrived }, g.arrived ? 'Changed back' : 'Marked as reached')) shut(); },
  phoneok: async e => { if (await quick('plan.confirm', { id: e.dataset.id }, 'New plan confirmed')) shut(); },
  remove: async e => { const g = G(e); if (confirm(`Remove ${g.name} from the book? Their link will stop working.`) && await quick('guest.remove', { id: g.id }, 'Removed')) shut(); },
  erase: async () => { if (!confirm('Erase the whole guest book? This can’t be undone.')) return; try { await act('event.delete'); boards.forEach(b => b.stop()); try { localStorage.removeItem(store); } catch {} location.href = '/'; } catch (e) { toast(e.message); } }
};
document.addEventListener('click', e => { const b = e.target.closest('[data-do]'), t = e.target.closest('[data-tab]'); if (b) doing[b.dataset.do](b); else if (t) { tab = t.dataset.tab; render(); $('#tab-' + tab).focus(); } });
app.addEventListener('keydown', e => { if (e.target.role !== 'tab' && e.target.getAttribute('role') !== 'tab') return; const k = ['guests', 'travel', 'cars'], d = { ArrowRight: 1, ArrowLeft: 2 }[e.key]; if (d) { tab = k[(k.indexOf(tab) + d) % 3]; render(); $('#tab-' + tab).focus(); } });
app.addEventListener('input', e => { if (e.target.id === 'find') { find = e.target.value; render(); } if (e.target.id === 'show') { show = e.target.value; render(); } });
$('#copykey').onclick = doing.savelink; $('#settings').onclick = settings;
$('#helpline').onclick = async () => { const { factsDialog } = await import('./helpline.js'), at = '/api/e/' + id + '/helpline'; factsDialog({ pop, shut, toast, guests: () => S.guests, load: () => call(at, key), save: (type, data) => call(at, key, { type, data }), tryIt: question => call(at, key, { type: 'ask', data: { question } }) }); };
setInterval(() => { if (!document.hidden && S && !dialog.open) load(true); }, 15000); document.addEventListener('visibilitychange', () => { if (!document.hidden && S && !dialog.open) load(true); });
const nudged = batched(() => { if (S && !dialog.open) load(true); });
const heard = m => { const said = headline(m, S.guests); if (!said) return; toast(said); if (urgent(m)) notify(said); };
extras().then(can => { if (!can.live || !canBuzz()) return; const b = Object.assign(document.createElement('button'), { className: 'btn small edge', type: 'button', textContent: 'Buzz me for older guests' }); b.onclick = async () => { b.hidden = (await Notification.requestPermission()) !== 'default'; }; $('#settings').before(b); });
load().then(async () => { const can = S && await extras(); if (can.aws) Object.assign($('#room'), { href: `/room/#${id}.${key}`, hidden: false }); if (can.helpline) $('#helpline').hidden = false; if (can.live) follow({ role: 'host', eventId: id, token: key, on: m => { heard(m); nudged(); } }); });
