import * as N from './engine.js';
import { marigold, leaf, fit } from './marigold.js';
const $ = s => document.querySelector(s), calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const panel = $('#panel'), map = $('#map'), toran = $('#toran');
const people = l => l.reduce((n, h) => n + h.size, 0), count = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
let all, replan, stage, now, timer, train = 'Delhi', dots, came, dirty = true;

function reset() {
  clearInterval(timer); all = N.makeWedding(); replan = null; now = N.NOW; stage = 'pick'; came = []; dots = []; const k = {};
  for (const h of all) for (let i = 0; i < h.size; i++) { k[h.city] = (k[h.city] ?? -1) + 1; dots.push({ h, k: k[h.city], tone: dots.length % 3 === 1 ? 'yellow' : 'orange', glow: 0 }); } dirty = true; render();
}
const travelling = h => h.status === 'ontrack' || h.status === 'confirmed';
const actions = {
  cancel() { replan = new N.Replan(all, train); stage = 'plan'; dirty = true; render(true); },
  approve() { replan.approve(); stage = 'calls'; render(true); timer = setInterval(() => { replan.step(); now += .5; dirty = true; if (replan.phase === 'done') { clearInterval(timer); stage = 'done'; render(true); } else update(); }, calm ? 60 : 260); },
  wedding() {
    stage = 'day'; render(true); const from = now, t0 = performance.now(), span = calm ? 1 : 15000, seen = new Set(all.filter(h => travelling(h) && h.trip.arr <= from).map(h => h.id));
    const go = t => { if (stage !== 'day') return; const p = Math.min(1, (t - t0) / span); now = from + (N.DEADLINE - from) * p; for (const h of all) if (travelling(h) && h.trip.arr <= now && !seen.has(h.id)) { seen.add(h.id); came.unshift(h); } update(); if (p < 1) requestAnimationFrame(go); else { stage = 'end'; render(true); } }; requestAnimationFrame(go);
  }, again: reset
};

/* panel */
const said = { planned: 'New plan ready', queued: 'Waiting', calling: 'Calling now', confirmed: 'Confirmed', family: 'Family to call' }, order = { calling: 0, family: 1, queued: 2, confirmed: 3 };
const row = h => `<li data-s="${h.status}"><b>${h.name}</b><span class="s r">${h.status === 'queued' && h.tries ? `No answer, try ${h.tries + 1} next` : said[h.status]}</span><small>${count(h.size, 'guest')}${h.elder ? ', one older' : ''}</small><small class="r">${h.status === 'family' ? h.why : h.plan.label}</small></li>`;
const tally = () => { const c = people(replan.hit.filter(h => h.status === 'confirmed')), f = people(replan.hit.filter(h => h.status === 'family')), n = people(replan.hit); return `<div class="tally"><div><b>${c}</b><span>guests confirmed</span></div><div><b>${n - c - f}</b><span>still to reach</span></div><div><b>${f}</b><span>for the family</span></div></div>`; };
const list = () => `<ul class="rows">${[...replan.hit].sort((a, b) => order[a.status] - order[b.status] || a.id - b.id).map(row).join('')}</ul>`;
const workers = () => replan.workers.map(w => { const n = [...replan.leases.values()].filter(l => l.worker === w.id && l.run === w.back).length; return `<button class="btn small edge" type="button" data-worker="${w.id}" ${w.up ? '' : 'disabled'}>${w.up ? `Stop server ${w.id + 1} (${n})` : `Server ${w.id + 1} is down`}</button>`; }).join('');
const here = () => people(all.filter(h => travelling(h) && h.trip.arr <= now));
const log = () => `<ul class="rows">${came.slice(0, 30).map(h => `<li data-s="${h.status}"><b>${h.name}</b><span class="r s">${h.status === 'confirmed' ? 'New plan' : ''}</span><small class="full">${count(h.size, 'guest')} from ${h.city}, ${N.clock(h.trip.arr)}</small></li>`).join('')}</ul>`;
const li = (k, v, s) => `<li><b>${k}</b><span class="r">${v}</span>${s ? `<small class="full">${s}</small>` : ''}</li>`;
const step = n => `<p class="step">Step ${n} of 4: ${['Cancel a train', 'Check the new plan', 'Reach every household', 'The wedding day'][n - 1]}</p>`;
const views = {
  pick: () => `${step(1)}<h3 tabindex="-1">It’s the day before the wedding. Which train does fog cancel?</h3><div class="grow"><fieldset class="pick"><legend class="sr">Choose a train to cancel</legend>${N.trains.map(c => `<label><input type="radio" name="train" value="${c}" ${c === train ? 'checked' : ''}><b>Train from ${c}</b><span>${people(all.filter(h => h.train === c))} guests</span></label>`).join('')}</fieldset></div><div class="foot"><button class="btn solid" type="button" data-do="cancel">Cancel the ${train} train</button></div>`,
  plan: () => { const lost = replan.hit.filter(h => !h.plan); return `${step(2)}<h3 tabindex="-1">${people(replan.hit)} guests in ${replan.hit.length} households need another way to Udaipur.</h3><div class="grow"><ul class="rows">${replan.options.map(o => { const u = o.seats - replan.seats[o.id]; return `<li><b>${o.label}</b><span class="r">${u} of ${o.seats} seats</span><small class="full">Arrives ${N.clock(o.arr)}</small><div class="meter"><i style="width:${u / o.seats * 100}%"></i></div></li>`; }).join('')}${li('Pickup cars regrouped', replan.cars.length, `No car carries more than ${N.CAR_SEATS}`)}${lost.length ? `<li data-s="family"><b>No seats in time</b><span class="r s">${count(people(lost), 'guest')}</span><small class="full">The family decides what to do</small></li>` : ''}</ul></div><div class="foot"><p>This is the suggested plan. Nobody has been called yet.</p><button class="btn solid" type="button" data-do="approve">Approve and call everyone</button></div>`; },
  calls: () => `${step(3)}<h3 tabindex="-1">Calling ${count(replan.hit.filter(h => h.plan).length, 'household')}.</h3><div data-live="tally">${tally()}</div><div class="grow" data-live="list">${list()}</div><div class="foot"><p>Try to break it: stop a server during the calls. Its calls are picked up again.</p><div class="workers" data-live="workers">${workers()}</div></div>`,
  done: () => { const a = replan.audit(), f = replan.hit.filter(h => h.status === 'family'); return `${step(3)}<h3 tabindex="-1">${people(replan.hit.filter(h => h.status === 'confirmed'))} of ${people(replan.hit)} guests have a new way there.</h3><div class="grow"><ul class="rows">${li('Households missed', a.missed, a.missed ? '' : 'Everyone confirmed or is on the family’s list')}${li('Calls made', a.calls)}${li('Calls cut off and picked up again', a.recovered, a.recovered ? 'A server was stopped during these calls' : 'You didn’t interrupt any calls this time')}${li('Called again after confirming', a.again)}${li('Routes or cars overfilled', a.oversold + a.overfull)}${f.map(row).join('')}</ul></div><div class="foot"><button class="btn solid" type="button" data-do="wedding">Go to the wedding day</button></div>`; },
  day: () => `${step(4)}<h3 tabindex="-1">Guests are arriving.</h3><div class="tally"><div><b data-live="here">${here()}</b><span>of 400 guests here</span></div></div><div class="grow" data-live="log">${log()}</div>`,
  end: () => { const m = 400 - here(); return `${step(4)}<h3 tabindex="-1">${m ? `${here()} guests made it. The family is calling the other ${m}.` : 'All 400 guests made it.'}</h3><div class="grow">${log()}</div><div class="foot"><a class="btn solid" href="/new">Start your own guest book</a><button class="text" type="button" data-do="again">Cancel a different train</button></div>`; }
};
const live = { tally, list, workers, here, log };
function render(focus) { panel.innerHTML = views[stage](); $('#clock').textContent = N.clock(now); if (focus) panel.querySelector('h3').focus({ preventScroll: true }); }
function update() { $('#clock').textContent = N.clock(now); for (const el of panel.querySelectorAll('[data-live]')) { const next = String(live[el.dataset.live]()); if (el._last === next) continue; const f = el.contains(document.activeElement) && document.activeElement.dataset.worker; el.innerHTML = el._last = next; if (f) el.querySelector(`[data-worker="${f}"]`)?.focus(); } }
// Server buttons are redrawn while calls run, which can swallow a click, so act on press.
const stop = e => { const b = e.target.closest('[data-worker]'); if (b && !b.disabled && stage === 'calls') { replan.stopWorker(+b.dataset.worker); update(); } };
panel.addEventListener('pointerdown', stop);
panel.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.closest('[data-worker]')) { e.preventDefault(); stop(e); } });
panel.addEventListener('click', e => { const a = e.target.closest('[data-do]'); if (a) actions[a.dataset.do](); });
panel.addEventListener('change', e => { if (e.target.name === 'train') { train = e.target.value; panel.querySelector('[data-do]').textContent = `Cancel the ${train} train`; } });
$('#reset').addEventListener('click', () => { reset(); panel.querySelector('h3').focus({ preventScroll: true }); });
const toneOf = d => ({ ontrack: d.tone, confirmed: 'lit', family: 'ask' })[d.h.status] || 'wilt';
for (const i of document.querySelectorAll('[data-tone]')) i.src = marigold(14, i.dataset.tone, 3).toDataURL();

/* toran: 400 flowers on strings, long at the sides and short over the headline, like a doorway */
let tx, tw, th, strings = [];
function layToran() {
  [tx, tw, th] = fit(toran); const small = tw < 720, s = small ? 8 : 17, n = small ? 34 : Math.min(58, Math.round(tw / 27)), weight = [];
  for (let i = 0; i < n; i++) { const c = Math.abs((i + .5) / n * 2 - 1); weight.push(small ? .5 + c ** 2.4 * 1.3 : .2 + c ** 2.6 * 2.2); }
  const total = weight.reduce((a, b) => a + b, 0); let left = 400; strings = weight.map((w, i) => { const k = Math.min(left, Math.floor((th - 34) / s), Math.max(2, Math.round(400 * w / total))); left -= k; return { x: (i + .5) / n * tw, n: k, s }; });
  for (let i = 0, guard = 0; left > 0 && guard < 5000; guard++, i = (i + 7) % n) if (strings[i].n * s < th - 50) { strings[i].n++; left--; }
  let k = 0; for (const g of strings) { g.from = k; k += g.n; } dirty = true;
}
function drawToran() {
  tx.clearRect(0, 0, tw, th); tx.strokeStyle = '#d9a53a'; tx.lineWidth = 2; tx.beginPath(); tx.moveTo(0, 2); tx.lineTo(tw, 2); tx.stroke();
  for (const g of strings) {
    tx.save(); tx.translate(g.x, 2); tx.strokeStyle = 'rgba(217,165,58,.7)'; tx.lineWidth = 1; tx.beginPath(); tx.moveTo(0, 0); tx.lineTo(0, g.n * g.s + 6); tx.stroke();
    leaf(tx, 0, g.n * g.s + 3, g.s * 1.5); for (let i = 0; i < g.n; i++) { const d = dots[g.from + i]; if (d) tx.drawImage(marigold(g.s, toneOf(d)), -g.s / 2, i * g.s + 3, g.s, g.s); } tx.restore();
  }
}

/* map */
let ctx, W, H; const lat = [19.08, 31.63], lon = [72, 88.4];
const at = p => { const small = W < 560, top = small ? 66 : 114, foot = small ? 108 : 104, dy = (H - top - foot) / (lat[1] - lat[0]), dx = Math.min((W - (small ? 112 : 190)) / (lon[1] - lon[0]), dy * 1.45), w = (lon[1] - lon[0]) * dx; return [(W - w) / 2 + (p.lon - lon[0]) * dx + (small ? 24 : 34), top + (lat[1] - p.lat) * dy]; };
const spiral = (k, gap) => { const r = gap * Math.sqrt(k + .5), a = k * 2.39996; return [r * Math.cos(a), r * Math.sin(a)]; };
const bend = (a, b, k) => [(a[0] + b[0]) / 2 + (b[1] - a[1]) * k, (a[1] + b[1]) / 2 - (b[0] - a[0]) * k], on = (a, c, b, t) => { const u = 1 - t; return [0, 1].map(i => u * u * a[i] + 2 * u * t * c[i] + t * t * b[i]); };
function legs(h) { const t = h.trip, a = at(N.CITIES[h.city]), b = at(N.VENUE); if (t.via) { const v = at(N.CITIES[t.via]); return [[a, bend(a, v, .1), v], [v, bend(v, b, .1), b]]; } return [[a, bend(a, b, t.mode === 'flight' ? .16 : .05), b]]; }
function place(h, t) { const l = legs(h); if (l.length === 1) return on(...l[0], t); return t < .7 ? on(...l[0], t / .7) : on(...l[1], (t - .7) / .3); }
function drawMap(t) {
  ctx.clearRect(0, 0, W, H); const small = W < 560, f = small ? 6 : 9, gap = small ? 2.6 : 4.1, v = at(N.VENUE), in_ = here(), homeGap = small ? 2.1 : 3.1, seen = new Set(); let home = 0;
  for (const h of all) { if (!travelling(h)) continue; const k = h.city + h.trip.label + h.trip.mode; if (seen.has(k)) continue; seen.add(k); ctx.strokeStyle = h.status === 'confirmed' ? '#ffb81c' : 'rgba(255,208,140,.3)'; ctx.lineWidth = h.status === 'confirmed' ? 1.6 : 1; ctx.setLineDash(h.trip.mode === 'train' ? [6, 4] : h.trip.mode === 'road' ? [2, 4] : []); for (const [a, c, b] of legs(h)) { ctx.beginPath(); ctx.moveTo(...a); ctx.quadraticCurveTo(...c, ...b); ctx.stroke(); } } ctx.setLineDash([]);
  for (const d of dots) {
    const h = d.h, [sx, sy] = spiral(d.k, gap), go = travelling(h) && now > h.trip.dep; let x, y;
    if (go && now >= h.trip.arr) { const [a, b] = spiral(home++, homeGap); x = v[0] + a; y = v[1] + b; } else if (go) { const p = place(h, (now - h.trip.dep) / (h.trip.arr - h.trip.dep)); x = p[0] + sx * .45; y = p[1] + sy * .45; } else { const c = at(N.CITIES[h.city]); x = c[0] + sx; y = c[1] + sy; }
    const s = h.status === 'calling' && !calm ? f * (1 + .18 * Math.sin(t / 130)) : f; ctx.drawImage(marigold(f, h.status === 'calling' ? 'yellow' : toneOf(d)), x - s / 2, y - s / 2, s, s);
  }
  ctx.font = `500 ${small ? 13 : 16}px Anek, sans-serif`; ctx.fillStyle = '#f9dfce';
  for (const [name, c] of Object.entries(N.CITIES)) { if (small && (name === 'Jaipur' || name === 'Indore') && in_ > 60) continue; const [x, y] = at(c), r = gap * Math.sqrt(c.guests); const right = name === 'Delhi' || name === 'Amritsar'; ctx.textAlign = right ? 'left' : name === 'Jaipur' ? 'right' : 'center'; if (right) ctx.fillText(name, x + r + 10, y + 5); else if (small && name === 'Lucknow') { ctx.textAlign = 'left'; ctx.fillText(name, x + r + 7, y + 1); } else if (name === 'Jaipur') ctx.fillText(name, x - r - 9, y + 5); else ctx.fillText(name, x, y + r + 20); }
  const off = 13 + Math.sqrt(in_) * homeGap; ctx.fillStyle = '#fff6e3'; ctx.font = `${small ? 18 : 24}px Rozha, serif`; const below = small && in_ > 60; ctx.textAlign = below ? 'center' : 'right'; if (below) ctx.fillText('Udaipur', v[0], v[1] + off + 13); else ctx.fillText('Udaipur', v[0] - off, v[1] + 8);
  if (!in_) { ctx.fillStyle = '#ffb81c'; ctx.beginPath(); ctx.arc(v[0], v[1], 4.5, 0, 7); ctx.fill(); }
}
const shown = new Map(), io = new IntersectionObserver(es => es.forEach(e => shown.set(e.target, e.isIntersecting))); io.observe(map); io.observe(toran);
const sizeMap = () => { [ctx, W, H] = fit(map); }; reset(); sizeMap(); layToran(); new ResizeObserver(sizeMap).observe(map); let tw0 = tw; new ResizeObserver(() => { if (toran.clientWidth !== tw0) { tw0 = toran.clientWidth; layToran(); } }).observe(toran);
const loop = t => { if (shown.get(map)) drawMap(t); if (shown.get(toran) && dirty) { dirty = false; drawToran(); } requestAnimationFrame(loop); }; requestAnimationFrame(loop);
