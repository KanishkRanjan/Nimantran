// The live board for one approved plan: every household is one marigold, and opens as its voice note gets made.
import { esc, count, call } from './common.js';
import { marigold, leaf, fit } from './marigold.js';
// What each state means, how far its flower has opened, and a mark so colour never has to carry it alone.
const SHOW = {
  queued: ['waiting for a voice note', 'Waiting for a voice note', .5], preparing: ['being made now', 'Voice note being made', .72], ready: ['ready, no answer yet', 'Voice note ready, no answer yet', .8, 'lit'],
  again: ['given a new route by you', 'New route chosen, tell them', .8, 'yellow'], confirmed: ['confirmed', 'Confirmed', 1, 'orange', '✓'], changed: ['not needing this plan any more', 'Doesn’t need this plan any more', .8, 'wilt', '–'],
  help: ['without a route yet', 'Needs another route', 1, 'ask', '?'], noreply: ['didn’t answer', 'Didn’t answer', 1, 'ask', '…'], failed: ['couldn’t get a voice note', 'No voice note could be made', 1, 'ask', '!']
};
const RING = ['help', 'noreply', 'failed'], MAKING = ['queued', 'preparing'], calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

function flower(x, state, cx, cy, size, open = SHOW[state][2], dpr = 2) {
  const [, , , tone, mark] = SHOW[state], s = size * open;
  if (!tone) { // a bud: closed and grey, then with the first petals showing
    if (state === 'preparing') { x.save(); x.beginPath(); x.rect(cx - s, cy - s, s * 2, s); x.clip(); x.drawImage(marigold(s, 'yellow', dpr), cx - s / 2, cy - s / 2, s, s); x.restore(); }
    else { x.fillStyle = '#c3b5a8'; x.beginPath(); x.ellipse(cx, cy - s * .12, s * .34, s * .46, 0, 0, 7); x.fill(); }
    x.fillStyle = '#7fa27c'; x.beginPath(); x.moveTo(cx - s * .44, cy - s * .04); x.quadraticCurveTo(cx, cy + s * .22, cx + s * .44, cy - s * .04); x.quadraticCurveTo(cx + s * .36, cy + s * .5, cx, cy + s * .5); x.quadraticCurveTo(cx - s * .36, cy + s * .5, cx - s * .44, cy - s * .04); x.fill(); return;
  }
  x.drawImage(marigold(s, tone, dpr), cx - s / 2, cy - s / 2, s, s); if (!mark) return;
  const r = size * .27; x.fillStyle = '#fff6e3'; x.beginPath(); x.arc(cx, cy, r, 0, 7); x.fill(); x.strokeStyle = x.fillStyle = mark === '✓' ? '#1d3b2a' : '#8e0c40'; x.lineWidth = Math.max(1.2, r * .26); x.lineCap = 'round'; x.lineJoin = 'round';
  if (mark === '✓') { x.beginPath(); x.moveTo(cx - r * .45, cy + r * .05); x.lineTo(cx - r * .1, cy + r * .4); x.lineTo(cx + r * .48, cy - r * .36); x.stroke(); }
  else if (mark === '…') for (const d of [-.5, 0, .5]) { x.beginPath(); x.arc(cx + d * r, cy, r * .17, 0, 7); x.fill(); }
  else { x.font = `700 ${r * 1.7}px Anek, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(mark, cx, cy + r * .14); }
}
const icons = {}; const icon = s => icons[s] ||= (() => { const c = document.createElement('canvas'); c.width = c.height = 66; const x = c.getContext('2d'); x.scale(3, 3); flower(x, s, 11, 11, 22, undefined, 3); return c.toDataURL(); })();

// `book()` gives the host page's latest copy of the book; `changed()` asks it to fetch a new one.
export function board(weddingId, key, replanId, { book, changed, contact, title }) {
  const path = `/api/w/${weddingId}/outreach/${replanId}`, el = document.createElement('section'); let data = null, list = [], timer, trouble = '', errors = 0, stopped = 0, used = false, seen = '', gone = false, tween = 0, grown = new Map(), busy = false;
  el.className = 'board'; el.setAttribute('aria-labelledby', `bt-${replanId}`);
  el.innerHTML = `<h2 id="bt-${replanId}"></h2><p class="sum"></p><p class="warn" hidden></p><canvas aria-hidden="true"></canvas><ul class="key"></ul><div class="demo" hidden><p role="status"></p><button class="btn small edge" type="button" id="crash-${replanId}"></button></div><div class="ring" hidden><h3></h3><ul></ul></div><details><summary id="all-${replanId}">See every household</summary><ul class="every"></ul></details><p class="sr" role="status"></p>`;
  const $ = s => el.querySelector(s), canvas = $('canvas'), put = (s, html) => { const x = $(s); if (x._last !== html) x.innerHTML = x._last = html; };
  const running = () => data?.running || (!data?.households.length && Date.now() < waitUntil), waitUntil = Date.now() + 90000;

  // The book is the truth about answers. Outreach only knows more when it is newer than our copy of the book.
  function settle(h) {
    const S = book(), g = S.guests.find(x => x.id === h.guestId); if (!g) return null; const p = g.plan, newer = +new Date(h.updatedAt) > S.now; let state = SHOW[h.state] ? h.state : 'queued';
    if (p?.replan === replanId && p.state === 'confirmed') state = 'confirmed'; else if (g.arrived || !p || p.replan !== replanId) state = 'changed'; else if (p.state === 'help') state = 'help'; else if (state === 'help' && !newer) state = 'again'; else if (state === 'confirmed' && !newer) state = 'again';
    return { g, state };
  }
  function draw() {
    if (!data) { el.hidden = true; return; } el.hidden = false;
    list = data.households.map(settle).filter(Boolean).sort((a, b) => a.g.added - b.g.added || (a.g.id < b.g.id ? -1 : 1));
    const n = Object.fromEntries(Object.keys(SHOW).map(s => [s, list.filter(x => x.state === s).length])), making = n.queued + n.preparing, ring = list.filter(x => RING.includes(x.state)), waiting = n.ready + n.again, total = list.length, crashed = stopped > Date.now();
    if (!total) { $('h2').textContent = running() ? 'Getting ready to make the voice notes.' : 'The voice notes haven’t started.'; $('.sum').textContent = running() ? '' : 'You can still send each household its plan yourself.'; }
    else {
      $('h2').textContent = making ? `Making voice notes. ${count(making, 'household')} to go.` : waiting ? `${count(waiting, 'household')} still to answer.` : ring.length ? `Everyone else is settled. ${count(ring.length, 'household')} for you to ring.` : n.confirmed < total ? 'Every household is settled.' : `${total === 1 ? 'The one household has' : `All ${total} households have`} a confirmed way there.`;
      $('.sum').textContent = `For guests from ${title}. Nimantran makes the voice notes and puts each one on the household’s own page. It doesn’t message anyone: you still send each plan on WhatsApp.`;
    }
    $('.warn').hidden = !trouble; $('.warn').textContent = trouble; canvas.hidden = !total;
    put('.key', Object.entries(SHOW).filter(([s]) => n[s]).map(([s, [words]]) => `<li><img src="${icon(s)}" alt="" width="22" height="22"><b>${n[s]}</b> ${words}</li>`).join(''));
    const back = used && !crashed; $('.demo').hidden = !total || !(data.running && making || used);
    $('.demo p').textContent = crashed ? 'Demo: the worker is stopped. It starts again by itself within a minute.' : back ? making ? 'Demo: the worker is running again and picking up where it stopped.' : n.failed ? `Demo: the worker came back. ${count(n.failed, 'household')} couldn’t get a voice note and ${n.failed === 1 ? 'is' : 'are'} in your list to ring.` : `Demo: the worker stopped and came back, and nobody was missed.` : 'Demo: see what happens if the worker making these breaks down.';
    const b = $('.demo button'); b.hidden = !(data.running && making) && !crashed; b.disabled = busy; b.textContent = crashed ? 'Start it again now' : 'Stop the worker for a minute';
    $('.ring').hidden = !ring.length; $('.ring h3').textContent = `Ring ${ring.length === 1 ? 'this household' : `these ${ring.length} households`}`;
    put('.ring ul', ring.map(({ g, state }) => `<li><div><b>${esc(g.name)}</b><small>${state === 'help' && g.plan?.why !== 'noseats' ? 'Asked for help' : state === 'help' ? 'No seat found' : SHOW[state][1]}</small></div><div class="do">${g.phone ? `<a class="btn small gold" href="tel:+${esc(g.phone)}" aria-label="Ring ${esc(g.name)}">Ring</a>` : '<span>No number saved</span>'}${contact(g)}</div></li>`).join(''));
    $('details').hidden = !total; put('.every', list.map(({ g, state }) => `<li><img src="${icon(state)}" alt="" width="22" height="22"><b>${esc(g.name)}</b><span>${SHOW[state][1]}</span></li>`).join(''));
    // Say only the big moments aloud, not every flower.
    const news = !total ? '' : making ? 'Voice notes are being made.' : `${n.confirmed} confirmed, ${waiting} still to answer, ${ring.length} to ring.`; if (news !== seen) $('.sr').textContent = seen = news;
    paint();
  }
  // Flowers hang on threads like the toran on the front page.
  function paint() {
    if (!list.length || !canvas.isConnected || canvas.hidden) return; const w = el.querySelector('.key').clientWidth, n = list.length, cell = n <= 12 ? Math.min(58, w / Math.min(n, 5)) : n <= 60 ? 44 : n <= 240 ? 30 : 20, cols = Math.min(n, Math.max(1, Math.floor(w / cell))), rows = Math.ceil(n / cols), gap = Math.min(w / cols, cell * 1.7), drop = 10;
    canvas.style.height = rows * cell + drop + cell * .75 + 'px'; const [x, cw] = fit(canvas), left = (cw - gap * cols) / 2; let moving = false;
    x.strokeStyle = '#d9a53a'; x.lineWidth = 2; x.beginPath(); x.moveTo(0, 1); x.lineTo(cw, 1); x.stroke();
    for (let c = 0; c < cols; c++) { const k = Math.floor((n - 1 - c) / cols) + 1, cx = left + gap * (c + .5), end = drop + k * cell; x.strokeStyle = '#b98a3a'; x.lineWidth = 1; x.beginPath(); x.moveTo(cx, 0); x.lineTo(cx, end); x.stroke(); leaf(x, cx, end - 3, Math.min(24, cell * .6), '#4f8a5b'); }
    list.forEach(({ g, state }, i) => { const to = SHOW[state][2]; let at = grown.get(g.id) ?? to; at = calm || Math.abs(to - at) < .01 ? to : at + (to - at) * .14; grown.set(g.id, at); if (at !== to) moving = true; flower(x, state, left + gap * (i % cols + .5), drop + cell * (Math.floor(i / cols) + .5), cell * .92, at); });
    cancelAnimationFrame(tween); if (moving && !document.hidden) tween = requestAnimationFrame(paint);
  }
  async function poll() {
    clearTimeout(timer); timer = 0; if (document.hidden || gone) return; const before = data && JSON.stringify(data.households.map(h => [h.guestId, h.state]));
    try { data = await call(path, key); errors = 0; trouble = ''; if (before && JSON.stringify(data.households.map(h => [h.guestId, h.state])) !== before && data.households.some(h => settle(h) && !MAKING.includes(h.state) && h.state !== 'ready')) changed(); }
    catch (e) { if (e.status === 404) { gone = true; el.hidden = true; return; } errors++; trouble = 'Can’t check for updates just now. Trying again.'; }
    if (gone) return; draw(); clearTimeout(timer); if (running() || errors || stopped > Date.now()) timer = setTimeout(poll, Math.min(2000 * 2 ** errors, 16000));
  }
  async function crash() {
    const on = !(stopped > Date.now()); busy = true; draw();
    try { await call(path + '/crash', key, { on }); stopped = on ? Date.now() + 60000 : 0; used = true; } catch (e) { trouble = e.message; } busy = false; draw(); if (!timer) poll();
  }
  $('.demo button').onclick = crash; const seeing = () => { if (!document.hidden && !timer && (!data || running() || errors)) poll(); }; document.addEventListener('visibilitychange', seeing);
  let width = 0; const size = new ResizeObserver(() => { if (el.clientWidth !== width) { width = el.clientWidth; paint(); } }); size.observe(el); document.fonts?.ready.then(paint); el.hidden = true; poll();
  return { el, draw, stop() { gone = true; clearTimeout(timer); cancelAnimationFrame(tween); size.disconnect(); document.removeEventListener('visibilitychange', seeing); } };
}
