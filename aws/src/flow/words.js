// The voice note, from fixed templates. It says only what is in the approved plan, and never the guest's name.
// One text per route and language, so 800 households on 5 routes need about 5 recordings, not 800.
export const xml = s => String(s).replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]);
const spell = n => [...String(n)].join(' '); // 12963 is read one digit at a time, as it's printed on a ticket

import { render, fill } from '../templates/index.js';

const day = (s, lang) => new Intl.DateTimeFormat(lang === 'hi' ? 'hi-IN-u-nu-latn' : 'en-IN', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(s + ':00Z'));
// शाम 7 बजे, सुबह 7 बजकर 40 मिनट, दोपहर साढ़े 12 बजे. Half past one and two have their own words.
export function clockHi(s) {
  const h = +s.slice(11, 13), m = +s.slice(14, 16), n = h % 12 || 12, part = h < 4 || h >= 20 ? 'रात' : h < 12 ? 'सुबह' : h < 16 ? 'दोपहर' : 'शाम';
  return `${part} ${m === 0 ? `${n} बजे` : m === 30 ? `${{ 1: 'डेढ़', 2: 'ढाई' }[n] || `साढ़े ${n}`} बजे` : `${n} बजकर ${m} मिनट`}`;
}
export function clockEn(s) {
  const h = +s.slice(11, 13), m = +s.slice(14, 16), part = h < 4 ? 'at night' : h < 12 ? 'in the morning' : h < 16 ? 'in the afternoon' : h < 20 ? 'in the evening' : 'at night';
  return `${h % 12 || 12}${m ? ':' + s.slice(14, 16) : ' o’clock'} ${part}`;
}

const T = {
  hi: {
    mode: { flight: 'फ़्लाइट', train: 'ट्रेन', bus: 'बस' }, drop: { Airport: 'हवाई अड्डे', Station: 'रेलवे स्टेशन', 'Bus stand': 'बस स्टैंड' }, gate: venue => `सीधे ${venue}`,
    lines: (w, gone, o, t) => [
      'नमस्ते।', `${fill(w.about, w)}, ${w.host} की ओर से यह संदेश है।`,
      `${t.mode[gone.mode]} ${spell(gone.number)} रद्द हो गई है। आपके लिए दूसरा रास्ता चुना गया है।`,
      `नया रास्ता है: ${o.label}।${o.number ? ` ${t.mode[o.mode]} नंबर ${spell(o.number)}।` : ''}`,
      `चलने का समय: ${day(o.dep, 'hi')}, ${clockHi(o.dep)}।`, `${o.drop === 'Gate' ? t.gate(w.venue) : t.drop[o.drop]} पहुँचने का समय: ${day(o.arr, 'hi')}, ${clockHi(o.arr)}।`,
      o.changes ? `रास्ते में ${o.changes} बार बदलना होगा।` : '', 'क्या यह ठीक है? कृपया अपने निमंत्रण के लिंक पर हाँ कहें, या मदद माँगें।', 'धन्यवाद।'
    ]
  },
  en: {
    mode: { flight: 'Flight', train: 'Train', bus: 'Bus' }, drop: { Airport: 'at the airport', Station: 'at the railway station', 'Bus stand': 'at the bus stand' }, gate: venue => `at ${venue}`,
    lines: (w, gone, o, t) => [
      'Hello.', `This is a message from ${w.host}, ${fill(w.about, w)}.`,
      `${t.mode[gone.mode]} ${spell(gone.number)} has been cancelled. Another way has been chosen for you.`,
      `Your new route is: ${o.label}.${o.number ? ` ${t.mode[o.mode]} number ${spell(o.number)}.` : ''}`,
      `It leaves on ${day(o.dep, 'en')}, at ${clockEn(o.dep)}.`, `It arrives ${o.drop === 'Gate' ? t.gate(w.venue) : t.drop[o.drop]} on ${day(o.arr, 'en')}, at ${clockEn(o.arr)}.`,
      o.changes ? `You’ll change ${o.changes === 1 ? 'once' : o.changes + ' times'} on the way.` : '', 'Does this work for you? Please say yes on your invitation link, or ask for help there.', 'Thank you.'
    ]
  }
};

export function voiceNote(meta, replan, option) {
  const lang = meta.lang === 'hi' ? 'hi' : 'en', [mode, number] = replan.key.split('|'), t = T[lang];
  const words = render(meta, lang).words, said = { title: meta.title, host: meta.hosts[0].name, about: words.noteAbout, venue: words.venue };
  const lines = t.lines(said, { mode, number }, option, t).filter(Boolean);
  return { lang, ssml: `<speak>${lines.map(l => `<s>${xml(l)}</s>`).join('')}</speak>` };
}
