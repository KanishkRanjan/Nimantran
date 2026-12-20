import { clashCard, DEMO_CALENDAR } from './clash-card.js';
import { $, esc, call, extras, toast, when, stamp, values } from './common.js';
import { garland } from './marigold.js';
import { follow, batched } from './live.js';
import { sharer } from './arrive.js';
const id = location.pathname.split('/')[2], token = location.hash.slice(1), app = $('#app');
const T = {
  en: { blessing: 'You and your family are warmly invited', and: 'and', dear: n => `Dear ${n}`, from: h => `With love, ${h}`, listen: 'Read this aloud', stop: 'Stop reading', other: 'हिन्दी', coming: 'Are you coming?', yes: 'Yes, we’re coming', no: 'Sorry, we can’t', how: 'How are you coming?', howSub: 'If your train or flight is cancelled, the family will know you need help.', people: 'How many of you?', city: 'Coming from', elder: 'An older guest is with us', by: 'Travelling by', mode: { flight: 'Flight', train: 'Train', bus: 'Bus', road: 'Road' }, num: { flight: 'Flight number', train: 'Train number', bus: 'Bus number (optional)' }, leaves: 'Leaves', arrives: 'Arrives', at: 'Arrives at', drop: { Airport: 'Airport', Station: 'Railway station', 'Bus stand': 'Bus stand', Gate: 'Straight to the venue' }, send: 'Send reply', later: 'I’ll add travel later', thanks: 'See you at the wedding!', thanksNo: 'We’ll miss you.', sorry: 'Thank you for telling us. If your plans change, you can still say yes.', change: 'Change my reply', yourTrip: 'Your journey', addTrip: 'Add how you’re travelling', reached: 'We’ve reached', reachedDone: 'The family knows you’re here.', reachedSub: 'Tap this when you get to the venue.', cancelled: (m, n) => `${m} ${n} is cancelled`, found: 'The family has found you another way. Does this work?', ok: 'Yes, this works', notok: 'No, I need help', helpT: 'The family is looking for another way for you.', helpP: 'They’ll get in touch. Please don’t book anything yet.', ring: 'Ring the family', newOk: 'Your new plan is confirmed', changes: n => n ? `${n} ${n === 1 ? 'change' : 'changes'}` : 'Direct', route: 'Route', back: 'Back', bad: 'This invitation won’t open.', retry: 'Try again', saved: 'Saved', fewer: 'Fewer people', more: 'More people', note: 'Hear the new plan', noteStop: 'Stop', noteBad: 'The voice note won’t play. Your plan is written here.', shareT: 'Let the family see you coming', shareP: 'Share your location for today’s journey. Only the family sees it, and it stops by itself when you reach the venue.', share: 'Share my location', sharing: 'The family can see you on the way. It stops when you reach.', unshare: 'Stop sharing', noGeo: 'This phone won’t share its location. Tap “We’ve reached” when you get there.', welcomeAt: g => `Welcome! You came in at ${g}.`, table: 'Your table', room: 'Your room', next: 'Next' },
  hi: { blessing: 'आप सपरिवार सादर आमंत्रित हैं', and: 'एवं', dear: n => `${n} जी`, from: h => `सप्रेम, ${h}`, listen: 'पढ़कर सुनाएँ', stop: 'रोकें', other: 'English', coming: 'क्या आप आ रहे हैं?', yes: 'हाँ, हम आ रहे हैं', no: 'क्षमा करें, नहीं आ पाएँगे', how: 'आप कैसे आ रहे हैं?', howSub: 'अगर आपकी ट्रेन या फ़्लाइट रद्द हुई, तो परिवार को पता चल जाएगा कि आपको मदद चाहिए।', people: 'आप कितने लोग हैं?', city: 'कहाँ से आ रहे हैं', elder: 'हमारे साथ बुज़ुर्ग हैं', by: 'किससे आ रहे हैं', mode: { flight: 'फ़्लाइट', train: 'ट्रेन', bus: 'बस', road: 'सड़क से' }, num: { flight: 'फ़्लाइट नंबर', train: 'ट्रेन नंबर', bus: 'बस नंबर (ज़रूरी नहीं)' }, leaves: 'चलने का समय', arrives: 'पहुँचने का समय', at: 'कहाँ पहुँचेंगे', drop: { Airport: 'हवाई अड्डा', Station: 'रेलवे स्टेशन', 'Bus stand': 'बस स्टैंड', Gate: 'सीधे विवाह स्थल' }, send: 'जवाब भेजें', later: 'यात्रा की जानकारी बाद में दूँगा/दूँगी', thanks: 'शादी में मिलते हैं!', thanksNo: 'आपकी कमी खलेगी।', sorry: 'बताने के लिए धन्यवाद। मन बदले तो अब भी हाँ कह सकते हैं।', change: 'जवाब बदलें', yourTrip: 'आपकी यात्रा', addTrip: 'यात्रा की जानकारी जोड़ें', reached: 'हम पहुँच गए', reachedDone: 'परिवार को पता है कि आप पहुँच गए हैं।', reachedSub: 'विवाह स्थल पर पहुँचकर इसे दबाएँ।', cancelled: (m, n) => `${m} ${n} रद्द हो गई है`, found: 'परिवार ने आपके लिए दूसरा रास्ता देखा है। क्या यह ठीक है?', ok: 'हाँ, यह ठीक है', notok: 'नहीं, मुझे मदद चाहिए', helpT: 'परिवार आपके लिए दूसरा रास्ता देख रहा है।', helpP: 'वे आपसे संपर्क करेंगे। अभी कोई टिकट न लें।', ring: 'परिवार को फ़ोन करें', newOk: 'आपकी नई यात्रा पक्की है', changes: n => n ? `${n} बार बदलना होगा` : 'सीधी यात्रा', route: 'रास्ता', back: 'वापस', bad: 'यह निमंत्रण नहीं खुल रहा।', retry: 'फिर कोशिश करें', saved: 'सहेज लिया', fewer: 'लोग घटाएँ', more: 'लोग बढ़ाएँ', note: 'नई यात्रा सुनें', noteStop: 'रोकें', noteBad: 'आवाज़ नहीं चल पाई। यात्रा की जानकारी यहाँ लिखी है।', shareT: 'परिवार को बताते चलें कि आप कहाँ हैं', shareP: 'आज की यात्रा के लिए अपनी लोकेशन साझा करें। इसे सिर्फ़ परिवार देखेगा, और विवाह स्थल पहुँचते ही यह अपने आप बंद हो जाएगी।', share: 'मेरी लोकेशन साझा करें', sharing: 'परिवार आपको रास्ते में देख सकता है। पहुँचते ही यह बंद हो जाएगा।', unshare: 'साझा करना बंद करें', noGeo: 'यह फ़ोन लोकेशन साझा नहीं कर रहा। पहुँचकर “हम पहुँच गए” दबाएँ।', welcomeAt: g => `स्वागत है! आप ${g} से अंदर आए।`, table: 'आपकी मेज़', room: 'आपका कमरा', next: 'अगला कार्यक्रम' }
};
let V, lang, view = '', size = 2, L, reading = false, A = null, share;
const long = { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit' };
const clock = s => lang === 'hi' ? when(s, 'hi').split(', ').pop() : when(s, 'en', { hour: 'numeric', minute: '2-digit' });
const voice = () => window.speechSynthesis?.getVoices().find(v => v.lang.replace('_', '-').startsWith(lang === 'hi' ? 'hi' : 'en-IN')) || (lang === 'en' && window.speechSynthesis?.getVoices().find(v => v.lang.startsWith('en')));
async function load() { try { take(await call('/api/g/' + id, token)); } catch (e) { const l = navigator.language?.startsWith('hi') ? 'hi' : 'en'; app.innerHTML = `<div class="lost"><h1 lang="${l}">${T[l].bad}</h1><p>${esc(e.message)}</p>${e.status === 404 ? '' : `<button class="btn gold" id="retry">${T[l].retry}</button>`}</div>`; const r = $('#retry'); if (r) r.onclick = load; } }
function take(v) { V = v; let saved; try { saved = localStorage.getItem('nimantran:lang'); } catch {} lang ||= ['hi', 'en'].includes(saved) ? saved : v.event.lang; size = v.guest.size; render(); more(); arrival(); }
async function act(type, data, done) { const bs = app.querySelectorAll('button'); bs.forEach(b => b.disabled = true); try { V = await call('/api/g/' + id, token, { type, data }); size = V.guest.size; view = ''; render(); if (done) toast(done); $('.sheet').scrollIntoView({ block: 'nearest' }); } catch (e) { bs.forEach(b => b.disabled = false); const er = $('.error', app); if (er) er.textContent = e.message; else toast(e.message); if (e.status === 409) load(); } }
const route = t => `<dl class="route">${t.label ? `<div><dt>${L.route}</dt><dd>${esc(t.label)}</dd></div>` : ''}<div><dt>${L.mode[t.mode]}</dt><dd>${esc(t.number || (t.changes === undefined ? '' : L.changes(t.changes)))}</dd></div><div><dt>${L.leaves}</dt><dd>${when(t.dep, lang)}</dd></div><div><dt>${L.arrives}</dt><dd>${when(t.arr, lang)}</dd></div><div><dt>${L.at}</dt><dd>${L.drop[t.drop]}</dd></div></dl>`;
const ringable = () => V.event.hosts.find(h => h.phone), ring = () => ringable() ? `<a class="btn edge" href="tel:+${ringable().phone}">${L.ring}</a>` : '';
const schedule = () => { const list = V.template[lang].schedule; return list.length > 1 ? `<ul class="sessions">${list.map(s => `<li><b>${esc(s.label)}</b> ${when(s.start, lang)}${s.place ? `, ${esc(s.place)}` : ''}</li>`).join('')}</ul>` : ''; };
const fill = (line, v) => line.replace(/\{(\w+)\}/g, (all, k) => v[k] ?? all), GATE = { en: v => `Straight to ${v}`, hi: v => `सीधे ${v}` };
const SHARED = ['blessing', 'thanks', 'ring', 'reachedSub', 'reachedDone', 'found', 'helpT', 'howSub'];
function wording() { const w = V.template[lang].words; return { ...T[lang], ...Object.fromEntries(SHARED.map(k => [k, w[k]])), from: host => fill(w.from, { host }), drop: { ...T[lang].drop, Gate: GATE[lang](w.venue) } }; }

function sheet() {
  const g = V.guest, p = V.plan;
  if (view === 'form') return form();
  if (g.arrived) return welcome();
  if (g.rsvp === 'yes' && p && p.state !== 'confirmed') { const title = p.cancelled ? L.cancelled(L.mode[p.cancelled.mode], esc(p.cancelled.number)) : ''; return p.option ? `<h2>${title}</h2><p>${L.found}</p>${route(p.option)}<div class="stack" id="note" hidden><button class="btn gold" data-a="note"></button></div><div class="stack"><button class="btn solid" data-a="confirm">${L.ok}</button><button class="btn edge" data-a="help">${L.notok}</button>${ring()}</div>` : `<h2>${title}</h2><p><b>${L.helpT}</b></p><p>${L.helpP}</p><div class="stack">${ring()}</div>`; }
  if (g.rsvp === 'yes') return `<h2>${p ? L.newOk : L.thanks}</h2>${g.trip ? route(g.trip) : `<div class="stack"><button class="btn solid" data-a="form">${L.addTrip}</button></div>`}${whereBox()}<div class="stack"><p>${L.reachedSub}</p><button class="btn ${g.trip ? 'solid' : 'edge'}" data-a="arrived">${L.reached}</button><button class="text" data-a="form">${L.change}</button></div>`;
  if (g.rsvp === 'no' && view !== 'ask') return `<h2>${L.thanksNo}</h2><p>${L.sorry}</p><div class="stack"><button class="btn edge" data-a="form">${L.yes}</button></div>`;
  return `<h2>${L.coming}</h2><div class="stack"><button class="btn solid" data-a="form">${L.yes}</button><button class="btn edge" data-a="no">${L.no}</button></div>`;
}
const named = n => n && (n[lang] || n.en);
const row = (dt, dd) => dd ? `<div><dt>${dt}</dt><dd>${dd}</dd></div>` : '';
function welcome() {
  const a = A?.arrived ? A : null, next = a?.next && `${a.next.name ? esc(a.next.name) + ', ' : ''}${when(a.next.start, lang)}${a.next.place ? ', ' + esc(a.next.place) : ''}`;
  return `<h2>${a?.gate ? L.welcomeAt(esc(named(a.gate))) : L.reachedDone}</h2>${a && (a.table || a.room || next) ? `<dl class="route">${row(L.table, esc(a.table))}${row(L.room, esc(a.room))}${row(L.next, next)}</dl>` : ''}`;
}
function whereBox() {
  if (!A?.travelDay) return '';
  return share?.on || A.sharing ? `<div class="opt"><p>${L.sharing}</p><button class="text" data-a="unshare">${L.unshare}</button></div>` : `<div class="opt"><b>${L.shareT}</b><p>${L.shareP}</p><button class="btn edge" data-a="share">${L.share}</button></div>`;
}
async function arrival() {
  if (!(await extras()).arrivals) return;
  try { A = await call(`/api/g/${id}/arrival`, token); } catch { return; }
  if (A.arrived) share?.stop('arrived'); else if (A.sharing) startSharing(false);
  if (view !== 'form') render();
}
function startSharing(agreed) {
  share ||= sharer({ post: d => call(`/api/g/${id}/location`, token, d), onStop: why => { if (why === 'denied') toast(L.noGeo); if (why !== 'user' && why !== 'arrived') load(); }, onError: e => { if (e.status) toast(e.message); } });
  if (!share.start(agreed)) toast(L.noGeo); else if (view !== 'form') render();
}
const stopSharing = () => { share?.stop('user'); return call(`/api/g/${id}/location`, token, { stop: true }).then(load, e => toast(e.message)); };
function form() {
  const g = V.guest, t = g.trip || { mode: 'train', drop: 'Station' };
  return `<h2>${L.how}</h2><p>${L.howSub}</p><form novalidate><div class="field"><span id="pl">${L.people}</span><div class="stepper" role="group" aria-labelledby="pl"><button type="button" data-a="less" aria-label="${L.fewer}">−</button><output id="size">${size}</output><button type="button" data-a="more" aria-label="${L.more}">+</button></div></div><label class="field"><span>${L.city}</span><input name="city" maxlength="60" value="${esc(g.city)}"></label><label class="check"><input type="checkbox" name="elder" ${g.elder ? 'checked' : ''}>${L.elder}</label><fieldset class="field"><legend>${L.by}</legend><div class="seg four">${Object.entries(L.mode).map(([k, n]) => `<label><input type="radio" name="mode" value="${k}" ${k === t.mode ? 'checked' : ''}>${n}</label>`).join('')}</div></fieldset><label class="field" id="num"><span></span><input name="number" maxlength="24" value="${esc(t.number)}" autocomplete="off"></label><label class="field"><span>${L.leaves}</span><input type="datetime-local" name="dep" value="${esc(t.dep)}"></label><label class="field"><span>${L.arrives}</span><input type="datetime-local" name="arr" value="${esc(t.arr)}"></label><label class="field" id="drop"><span>${L.at}</span><select name="drop">${Object.entries(L.drop).map(([k, n]) => `<option value="${k}" ${k === t.drop ? 'selected' : ''}>${n}</option>`).join('')}</select></label><p class="error" role="alert"></p><button class="btn solid" type="submit">${L.send}</button><button class="text" type="button" data-a="later">${L.later}</button>${g.rsvp === 'yes' ? `<button class="text" type="button" data-a="no">${L.no}</button>` : ''}<button class="text" type="button" data-a="back">${L.back}</button></form>`;
}
function draw() { garland($('#garland'), V.guest.rsvp === 'no' && view !== 'form' ? 1 : size); }
function render() {
  const w = V.event; L = wording(); document.documentElement.lang = lang; document.title = w.title;
  app.innerHTML = `<div class="gtop"><span></span><button class="text" data-a="lang" lang="${lang === 'hi' ? 'en' : 'hi'}">${L.other}</button></div><canvas id="garland" aria-hidden="true"></canvas><article class="card"><p class="blessing">${L.blessing}</p><h1 lang="${lang}">${esc(w.title)}</h1><p class="place">${when(w.start, lang, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}<br>${clock(w.start)}<br>${esc(w.venue)}, ${esc(w.city)}</p>${schedule()}<p class="dear"><b>${esc(L.dear(V.guest.name))}</b><br>${esc(L.from(w.hosts[0].name))}</p><button class="text" data-a="listen" ${voice() ? '' : 'hidden'}>${L.listen}</button></article><section class="sheet" lang="${lang}">${sheet()}</section>`;
  draw(); drawNote(); panel?.update(lang, talkable() && can.voice); askLang(); const f = $('form', app); if (!f) return;
  const go = () => { const m = f.elements.mode.value; $('#num').hidden = $('#drop').hidden = m === 'road'; if (m !== 'road') $('#num span').textContent = L.num[m]; };
  f.addEventListener('change', e => { if (e.target.name === 'mode') { f.elements.drop.value = { flight: 'Airport', train: 'Station', bus: 'Bus stand', road: 'Gate' }[e.target.value]; go(); } if (e.target.name === 'dep' && !f.elements.arr.value) f.elements.arr.value = e.target.value; }); go(); if (!f.elements.dep.value) f.elements.dep.min = stamp(Date.now());
  f.addEventListener('submit', e => { e.preventDefault(); $('.error', app).textContent = ''; const d = values(f); act('rsvp', { rsvp: 'yes', size, city: d.city, elder: !!d.elder, trip: { mode: d.mode, number: d.number, dep: d.dep, arr: d.arr, drop: d.drop } }, L.saved); });
}
// Extras that only the AWS version has: a voice note about the new plan, and a call about it.
let can = {}, note = {}, panel; const player = new Audio(), pending = () => { const g = V.guest, p = V.plan; return !!(g.rsvp === 'yes' && !g.arrived && p?.option && p.state !== 'confirmed'); }, talkable = () => pending() || (V.guest.rsvp === 'none' && !V.plan);
const NOTE_LIFE = 4 * 60000, findNote = async () => { const option = V.plan.option.id, { url } = await call(`/api/g/${id}/audio`, token); note = { url, option, at: Date.now() }; return url; };
async function more() {
  if (!talkable()) return; can = await extras(); if (!can.aws) return;
  if (can.voice && !panel) try { const { talk } = await import('./talk.js'); if (!panel) { panel = talk({ ticket: async () => (await call(`/api/g/${id}/voice`, token, {})).ticket, refresh, quiet: () => { window.speechSynthesis?.cancel(); player.pause(); } }); app.after(panel.el); } } catch {}
  panel?.update(lang, talkable() && can.voice); if (!player.paused || !pending()) return; try { await findNote(); } catch {} drawNote();
}
// What the voice said doesn't count. Show what the book now holds, without losing the page if the network blinks.
async function refresh() { const was = V.plan?.state; try { const v = await call('/api/g/' + id, token); V = v; if (view === 'form') return; size = v.guest.size; render(); if (v.plan?.state !== was) toast(L.saved); } catch (e) { toast(e.message); } }
function drawNote() { const box = $('#note'); if (!pending() || note.option !== V.plan.option.id) player.pause(); if (!box) return; box.hidden = !note.url || note.option !== V.plan.option?.id; $('button', box).textContent = player.paused ? L.note : L.noteStop; }
async function playNote() { if (!player.paused) { player.pause(); return; } window.speechSynthesis?.cancel(); try { if (Date.now() - note.at > NOTE_LIFE) await findNote(); if (!note.url) throw 0; if (player.src !== note.url) player.src = note.url; player.currentTime = 0; await player.play(); } catch (e) { if (e?.name !== 'AbortError') toast(L.noteBad); } }
player.onplay = player.onpause = player.onended = () => V && drawNote(); player.preload = 'none';
function listen() {
  const s = window.speechSynthesis; if (reading) { s.cancel(); return; } const w = V.event, p = V.plan, o = p?.state !== 'confirmed' && p?.option;
  const u = new SpeechSynthesisUtterance([L.blessing, w.title, when(w.start, lang, long), `${w.venue}, ${w.city}`, o ? `${L.cancelled(L.mode[p.cancelled.mode], p.cancelled.number)}. ${L.found} ${o.label}. ${L.leaves} ${when(o.dep, lang)}. ${L.arrives} ${when(o.arr, lang)}` : ''].filter(Boolean).join('। '));
  u.voice = voice(); u.lang = u.voice.lang; u.rate = .88; const set = on => { reading = on; const b = $('[data-a=listen]'); if (b) b.textContent = on ? L.stop : L.listen; }; u.onend = u.onerror = () => set(false); set(true); s.speak(u);
}
app.addEventListener('click', e => {
  const b = e.target.closest('[data-a]'); if (!b) return; const a = b.dataset.a, g = V.guest;
  if (a === 'lang') { window.speechSynthesis?.cancel(); lang = lang === 'hi' ? 'en' : 'hi'; try { localStorage.setItem('nimantran:lang', lang); } catch {} render(); }
  else if (a === 'listen') { player.pause(); listen(); } else if (a === 'note') playNote(); else if (a === 'form') { view = 'form'; render(); $('.sheet').scrollIntoView(); } else if (a === 'back') { view = ''; size = g.size; render(); }
  else if (a === 'less' || a === 'more') { size = Math.max(1, Math.min(30, size + (a === 'more' ? 1 : -1))); $('#size').textContent = size; draw(); }
  else if (a === 'later') { const f = $('form', app); act('rsvp', { rsvp: 'yes', size, city: f.elements.city.value, elder: f.elements.elder.checked, trip: g.trip }, L.saved); }
  else if (a === 'share') startSharing(true); else if (a === 'unshare') stopSharing();
  else if (a === 'arrived' && (share?.on || A?.sharing)) stopSharing().then(() => act(a, {}, L.saved));
  else if (a === 'no') act('rsvp', { rsvp: 'no' }, L.saved); else if (a === 'confirm') act('confirm', { option: V.plan.option.id, plan: V.plan.id }, L.saved); else act(a, {}, L.saved);
});
window.speechSynthesis?.addEventListener?.('voiceschanged', () => { const b = $('[data-a=listen]'); if (b) b.hidden = !voice(); });
addEventListener('resize', () => V && draw());
document.addEventListener('visibilitychange', () => { if (!document.hidden && V && view !== 'form') load(); });
const nudged = batched(() => { if (V && view !== 'form') load(); });
let help, helpLang; const askLang = () => { if (help && helpLang !== lang) { helpLang = lang; help.update(lang); } if (help) help.el.hidden = V.guest.rsvp === 'no'; };
async function helpline() { const { helpline: make } = await import('./helpline.js'); help = make({ greet: l => call(`/api/g/${id}/helpline?lang=${l}`, token), ask: (question, l) => call(`/api/g/${id}/helpline`, token, { question, lang: l }), hostPhone: ringable()?.phone }); document.body.insertBefore(help.el, $('#toast')); askLang(); }
function clashes() {
  const el = document.createElement('section'); el.className = 'card'; el.innerHTML = '<h2>Clash check</h2><p>See if two things you are going to overlap, and when to leave.</p><button class="btn edge" type="button">Check my calendar (demo)</button><div></div>'; app.after(el);
  $('button', el).addEventListener('click', async e => { e.target.disabled = true; try { $('div', el).innerHTML = clashCard((await call(`/api/g/${id}/clashes`, token, { calendar: DEMO_CALENDAR })).clashes); } catch (err) { toast(err.message); } e.target.disabled = false; });
}
load().then(async () => { const can = V ? await extras() : {}; if (can.aws) clashes(); if (can.helpline) helpline().catch(() => {}); if (can.live) follow({ role: 'guest', eventId: id, token, on: nudged }); });
