import { esc } from './common.js';

export const QUESTION_MAX = 500, EMERGENCY_NUMBER = '112';
export const WORDS = {
  en: { title: 'Ask the helpline', label: 'Your question', placeholder: 'Is there parking? What time is dinner?', ask: 'Ask', asking: 'Asking…', whatsapp: 'Ask on WhatsApp instead', checked: 'Checked against the family’s own details.', handed: 'The family can see your question.', ring: 'Ring the family', emergency: `Ring ${EMERGENCY_NUMBER} now`, ai: 'AI' },
  hi: { title: 'हेल्पलाइन से पूछें', label: 'आपका सवाल', placeholder: 'पार्किंग है क्या? खाना कब है?', ask: 'पूछें', asking: 'पूछ रहे हैं…', whatsapp: 'WhatsApp पर पूछें', checked: 'परिवार की दी हुई जानकारी से जाँचा गया।', handed: 'परिवार आपका सवाल देख सकता है।', ring: 'परिवार को फ़ोन करें', emergency: `अभी ${EMERGENCY_NUMBER} पर फ़ोन करें`, ai: 'AI' },
};
export const TOPICS = { schedule: 'Schedule', venue: 'Venue', parking: 'Parking', food: 'Food', rooms: 'Rooms', travel: 'Travel', other: 'Other' };

export const whatsappLink = w => `https://wa.me/${encodeURIComponent(w.number)}?text=${encodeURIComponent(w.text)}`;

export function replyHtml(r, lang, hostPhone) {
  const L = WORDS[lang === 'hi' ? 'hi' : 'en'], ring = hostPhone ? `<a class="btn edge" href="tel:+${esc(hostPhone)}">${L.ring}</a>` : '';
  if (r.emergency) return `<p class="said urgent">${esc(r.text)}</p><a class="btn solid" href="tel:${EMERGENCY_NUMBER}">${L.emergency}</a>${ring}`;
  if (r.handover) return `<p class="said">${esc(r.text)}</p><small>${L.handed}</small>${ring}`;
  return `<p class="said">${esc(r.text)}</p><small>${L.checked}</small>`;
}

export function helpline({ greet, ask, hostPhone, doc = document }) {
  const el = doc.createElement('section'); el.className = 'talk helpline'; let lang = 'en', greeting = '', whatsapp = null;
  el.innerHTML = `<h2></h2><p class="greet"></p><form novalidate><label class="field"><span></span><textarea name="q" rows="2" maxlength="${QUESTION_MAX}"></textarea></label><button class="btn solid" type="submit"></button></form><div class="reply" aria-live="polite"></div><a class="btn edge whatsapp" target="_blank" rel="noopener" hidden></a>`;
  const form = el.querySelector('form'), reply = el.querySelector('.reply'), button = form.querySelector('button');
  const draw = () => { const L = WORDS[lang]; el.lang = lang; el.querySelector('h2').textContent = L.title; el.querySelector('.greet').textContent = greeting; form.querySelector('span').textContent = L.label; form.elements.q.placeholder = L.placeholder; button.textContent = button.disabled ? L.asking : L.ask; const wa = el.querySelector('a.whatsapp'); wa.hidden = !whatsapp; if (whatsapp) { wa.textContent = L.whatsapp; wa.href = whatsappLink(whatsapp); } };
  async function update(next) { lang = next === 'hi' ? 'hi' : 'en'; draw(); try { ({ greeting = '', whatsapp = null } = await greet(lang)); } catch { greeting = ''; whatsapp = null; } draw(); }
  form.addEventListener('submit', async e => {
    e.preventDefault(); const question = form.elements.q.value.trim(); if (!question) return;
    button.disabled = true; draw(); reply.innerHTML = '';
    try { reply.innerHTML = replyHtml(await ask(question, lang), lang, hostPhone); form.elements.q.value = ''; }
    catch (x) { reply.innerHTML = `<p class="error" role="alert">${esc(x.message)}</p>`; }
    button.disabled = false; draw();
  });
  return { el, update };
}

const REASONS = { 'not-in-facts': 'Not in your facts', guardrail: 'Guardrails couldn’t ground the answer', 'other-guest': 'Asked about another guest', emergency: 'Emergency: they were told to ring 112' };
export const askRow = (a, guests = []) => `<li${a.emergency ? ' class="urgent"' : ''}><div><b>${esc(guests.find(g => g.id === a.guestId)?.name ?? 'A guest')}</b><small>“${esc(a.question)}”<br>${esc(REASONS[a.reason] ?? a.reason)}${a.channel === 'whatsapp' ? ', on WhatsApp' : ''}, ${new Date(a.at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' })}</small></div><button class="text" type="button" data-ask="${esc(a.id)}">Answered</button></li>`;
export const factRow = f => `<li><div><b>${esc(TOPICS[f.topic] ?? f.topic)}</b><small>${esc(f.en)}${f.hi ? `<br><span lang="hi">${esc(f.hi)}</span>` : ''}</small></div><button class="text" type="button" data-fact="${esc(f.id)}">Remove</button></li>`;

export function factsDialog({ pop, shut, load, save, tryIt, toast, guests = () => [] }) {
  let facts = [], asks = [];
  const draw = () => {
    pop(`<form novalidate><h2>Helpline</h2>${asks.length ? `<h3>Questions for you</h3><ul class="assign facts">${asks.map(a => askRow(a, guests())).join('')}</ul>` : ''}<p>Guests ask the AI helpline on their invitation page. It answers only from what you write here, the guest count, your gates and parking, and the schedule. Each answer is checked by Amazon Bedrock Guardrails. When it isn’t sure, it tells the guest you’ll get back to them, and you see the question here.</p>
    ${facts.length ? `<ul class="assign facts">${facts.map(factRow).join('')}</ul>` : '<p><b>No facts yet.</b> Add what guests keep asking: dinner time, the dress code, where to park.</p>'}
    <div class="grid2"><label class="field"><span>About</span><select name="topic">${Object.entries(TOPICS).map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select></label><span></span></div>
    <label class="field"><span>In English</span><textarea name="en" rows="2" maxlength="500" placeholder="Dinner is served from 8 pm on the lawn."></textarea></label>
    <label class="field"><span>In Hindi (optional)</span><textarea name="hi" rows="2" maxlength="500" lang="hi"></textarea></label>
    <p class="error" role="alert"></p><div class="actions"><button class="btn solid" type="submit">Add this fact</button><button class="text" type="button" data-do="shut">Close</button></div>
    <div class="opt"><label class="field"><span>Try a question as a guest would</span><input name="try" maxlength="500" placeholder="Is there parking?"></label><button class="btn small edge" type="button" data-try>Ask</button><p class="tried" aria-live="polite"></p></div></form>`, true);
    const f = document.querySelector('dialog form');
    f.addEventListener('submit', async e => { e.preventDefault(); const er = f.querySelector('.error'); er.textContent = ''; try { take(await save('fact.put', { topic: f.elements.topic.value, en: f.elements.en.value, hi: f.elements.hi.value || undefined }));  toast('Added. The helpline knows it within a minute.'); } catch (x) { er.textContent = x.message; } });
    f.addEventListener('click', async e => {
      const gone = e.target.closest('[data-fact]'), done = e.target.closest('[data-ask]'), trying = e.target.closest('[data-try]');
      if (gone) try { take(await save('fact.remove', { id: gone.dataset.fact })); toast('Removed'); } catch (x) { toast(x.message); }
      if (done) try { take(await save('ask.clear', { id: done.dataset.ask })); } catch (x) { toast(x.message); }
      if (trying) { const out = f.querySelector('.tried'), q = f.elements.try.value.trim(); if (!q) return; out.textContent = 'Asking…'; try { const r = await tryIt(q); out.textContent = `${r.handover ? 'Hands over to you: ' : 'Answers: '}${r.text}`; } catch (x) { out.textContent = x.message; } }
    });
  };
  const take = v => { facts = v.facts; asks = v.asks ?? []; draw(); };
  return load().then(take, x => { toast(x.message); shut(); });
}
