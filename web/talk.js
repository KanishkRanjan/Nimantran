// Talk to Nimantran: a short voice call about this household's own new plan.
import { esc } from './common.js';
import { marigold } from './marigold.js';
const T = {
  en: { title: 'Rather talk?', about: 'A computer voice, not a person. It can explain your new plan, save your answer or ask the family for help.', start: 'Talk to Nimantran', end: 'End call', said: 'What was said', you: 'You', it: 'Nimantran', ask: 'Allow the microphone to start.', connecting: 'Connecting…', listening: 'Listening. Please speak.', speaking: 'Nimantran is speaking.', closing: 'Finishing the call.',
    done: 'The call has ended. The card above shows what’s saved.', away: 'The call ended because you left this page. The card above shows what’s saved.', mic: 'The microphone is blocked or missing, so we can’t hear you.', failed: 'The call didn’t connect.', dropped: 'The call was cut off. The card above shows what’s saved.', use: 'You can still answer with the buttons above.' },
  hi: { title: 'बोलकर जवाब देना चाहें?', about: 'यह कंप्यूटर की आवाज़ है, कोई व्यक्ति नहीं। यह आपको नई यात्रा समझा सकती है, आपका जवाब दर्ज कर सकती है या परिवार से मदद माँग सकती है।', start: 'निमंत्रण सहायक से बात करें', end: 'बातचीत बंद करें', said: 'क्या बात हुई', you: 'आप', it: 'सहायक', ask: 'शुरू करने के लिए माइक की अनुमति दें।', connecting: 'जोड़ रहे हैं…', listening: 'सुन रहे हैं, बोलिए।', speaking: 'सहायक बोल रहा है।', closing: 'बातचीत पूरी हो रही है।',
    done: 'बातचीत पूरी हुई। जो दर्ज हुआ है, वह ऊपर कार्ड में है।', away: 'आप इस पेज से हटे, इसलिए बातचीत बंद हो गई। जो दर्ज हुआ है, वह ऊपर कार्ड में है।', mic: 'माइक बंद है या नहीं मिला, इसलिए आपकी आवाज़ नहीं आ रही।', failed: 'बातचीत नहीं जुड़ पाई।', dropped: 'बातचीत बीच में कट गई। जो दर्ज हुआ है, वह ऊपर कार्ड में है।', use: 'आप ऊपर के बटन से भी जवाब दे सकते हैं।' }
};

const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
// One call. Must be started inside a tap: iPhones only allow sound that begins there. `on` hears everything that happens.
function dial(getTicket, lang, on) {
  let over = false, ending = false, ready = false, stream, ws, lock, slow, mic, speaker, ctx;
  const session = navigator.audioSession, finish = (why, words) => { // `words` is the server's own explanation, if it gave one
    if (over) return; over = true; clearTimeout(slow); document.removeEventListener('visibilitychange', hidden); removeEventListener('pagehide', leave);
    release(); try { speaker?.port.postMessage('stop'); } catch {} try { if (ws?.readyState === 1) ws.send('{"type":"stop"}'); ws?.close(); } catch {}
    ctx?.close().catch(() => {}); lock?.release().catch(() => {}); if (session) try { session.type = 'auto'; } catch {} queueMicrotask(() => on('over', why, words));
  };
  const release = () => { try { mic?.port.postMessage('stop'); } catch {} stream?.getTracks().forEach(t => { t.onended = null; t.stop(); }); };
  const leave = () => finish('away'), hidden = () => { if (document.hidden) leave(); };
  // The last words may still be playing when the server says goodbye. Let them finish, with the microphone already off.
  const close = () => { if (ending || over) return; ending = true; clearTimeout(slow); release(); on('state', 'closing'); speaker.port.postMessage('drain'); slow = setTimeout(finish, 20000, 'done'); };
  const hear = ({ data }) => {
    if (over) return; if (typeof data !== 'string') { if (!ending && data.byteLength > 1) { const pcm = data.byteLength % 2 ? data.slice(0, -1) : data; speaker.port.postMessage(pcm, [pcm]); } return; }
    let m; try { m = JSON.parse(data); } catch { return; }
    if (m.type === 'ready') { ready = true; clearTimeout(slow); on('ready'); on('state', 'listening'); }
    else if (m.type === 'text') on('text', m); else if (m.type === 'interrupted') { speaker.port.postMessage('flush'); on('state', 'listening'); } else if (m.type === 'plan') on('plan');
    else if (m.type === 'end') close(); else if (m.type === 'error') finish(ready ? 'dropped' : 'failed', typeof m.message === 'string' ? m.message.slice(0, 200) : '');
  };
  (async () => {
    document.addEventListener('visibilitychange', hidden); addEventListener('pagehide', leave); if (session) try { session.type = 'play-and-record'; } catch {}
    ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' }); ctx.resume().catch(() => {}); const code = ctx.audioWorklet.addModule('/talk-worklet.js'); code.catch(() => {});
    on('state', 'ask');
    try { const s = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); stream = s; if (over) return release(); s.getTracks().forEach(t => { t.onended = () => finish('mic'); }); } catch { return finish('mic'); }
    on('state', 'connecting'); slow = setTimeout(finish, 20000, 'failed'); await code;
    // The ticket lasts a minute, so ask for it only once the microphone question is settled.
    const ticket = await getTicket(); if (over) return; if (!ticket) return finish('failed');
    ctx.onstatechange = () => { if (ctx.state === 'interrupted') finish('dropped'); else if (ctx.state === 'suspended') ctx.resume().catch(() => {}); };
    speaker = new AudioWorkletNode(ctx, 'speaker', { numberOfInputs: 0, outputChannelCount: [1] }); speaker.connect(ctx.destination); speaker.onprocessorerror = () => finish('dropped');
    speaker.port.onmessage = ({ data }) => { if (over) return; if (data.drained) finish('done'); else if (ending) return; else if ('playing' in data) on('state', data.playing ? 'speaking' : 'listening'); else on('level', data.level); };
    mic = new AudioWorkletNode(ctx, 'mic', { outputChannelCount: [1] }); ctx.createMediaStreamSource(stream).connect(mic).connect(ctx.destination); // its output is silent; some browsers only run connected nodes
    mic.port.onmessage = ({ data }) => { if (over || ending || !ready) return; on('level', data.level, true); if (ws.readyState === 1 && ws.bufferedAmount < 64000) ws.send(data.pcm); };
    ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/voice?ticket=${encodeURIComponent(ticket)}&lang=${lang}`); ws.binaryType = 'arraybuffer';
    ws.onmessage = hear; ws.onclose = () => { if (!ending) finish(ready ? 'dropped' : 'failed'); };
    navigator.wakeLock?.request('screen').then(l => { lock = l; if (over) l.release(); }).catch(() => {});
  })().catch(() => finish('failed'));
  return { end: () => finish('done') };
}

// The panel under the card. It sits outside the card, so redrawing the card never disturbs a call.
export function talk({ ticket, refresh, quiet }) {
  const el = document.createElement('section'), flowers = { off: 'wilt', listening: 'orange', speaking: 'lit' }; let L, call, offer = false, state = '', note = '', words = '', said = [];
  el.className = 'talk'; el.setAttribute('aria-labelledby', 'talkt');
  el.innerHTML = `<div class="offer"><h2 id="talkt"></h2><p class="about"></p></div><p class="note"></p><div class="now" hidden><img alt="" width="56" height="56"><b></b></div><div class="said" role="log" aria-live="off" tabindex="0" hidden></div><button class="btn edge start" type="button"></button><button class="btn solid end" type="button" hidden></button><p class="sr" role="status"></p>`;
  const $ = s => el.querySelector(s), flower = $('img'), live = m => { $('.sr').textContent = m; };
  const lines = () => { const box = $('.said'); box.hidden = !said.length; box.innerHTML = said.map(s => `<p><b>${L[s.who === 'guest' ? 'you' : 'it']}</b> ${esc(s.text)}</p>`).join(''); box.scrollTop = box.scrollHeight; };
  const draw = () => {
    el.hidden = !offer && !call && !note; el.classList.toggle('live', !!call); document.body.classList.toggle('calling', !!call);
    $('#talkt').textContent = L.title; $('.about').textContent = L.about; $('.offer').hidden = !!call || !offer; $('.start').textContent = L.start; $('.start').hidden = !!call || !offer; $('.end').textContent = L.end; $('.end').hidden = !call;
    $('.note').textContent = note ? words || [L[note], offer && L.use].filter(Boolean).join(' ') : ''; $('.note').hidden = !note || !!call; $('.now').hidden = !call; $('.now b').textContent = L[state] || ''; $('.said').setAttribute('aria-label', L.said);
    const src = marigold(56, flowers[state] || flowers.off); if (flower.dataset.tone !== state) { flower.dataset.tone = state; flower.src = src.toDataURL(); flower.style.transform = ''; } lines();
  };
  const heard = m => {
    const text = String(m.text || '').trim(), last = said.at(-1); if (!text) return;
    // Captions may come as growing sentences or as separate ones; either way a speaker's turn stays in one piece.
    if (last?.who === m.who) { if (text.startsWith(last.part)) last.text = last.text.slice(0, -last.part.length) + text; else last.text += ' ' + text; last.part = text; } else said.push({ who: m.who, text, part: text }); lines();
  };
  const begin = () => {
    if (call) return; quiet(); note = ''; said = []; state = 'ask'; live(L.ask);
    call = dial(ticket, el.lang, (type, x, mine) => {
      if (type === 'state') { state = x; if (x === 'connecting') live(L.connecting); draw(); } else if (type === 'ready') live(L.listening); else if (type === 'text') heard(x); else if (type === 'plan') refresh();
      else if (type === 'level') { if (!calm && !!mine === (state === 'listening')) flower.style.transform = `scale(${Math.min(1, .72 + x * 1.6).toFixed(2)})`; }
      else if (type === 'over') { const had = el.contains(document.activeElement); call = null; state = ''; note = x; words = mine || ''; draw(); live($('.note').textContent); if (had && offer) $('.start').focus(); if (x !== 'mic') refresh(); }
    }); draw(); $('.end').focus({ preventScroll: true });
  };
  $('.start').onclick = begin; $('.end').onclick = () => call?.end();
  // Once they've answered, a call that never happened isn't news.
  return { el, update(lang, on) { L = T[lang]; el.lang = lang; if (offer && !on && !call && ['mic', 'failed'].includes(note)) note = ''; offer = on; draw(); } };
}
