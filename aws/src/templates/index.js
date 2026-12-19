import firstTemplate from './wedding.js';
import fest from './fest.js';

export const TEMPLATES = Object.freeze({ [firstTemplate.name]: firstTemplate, [fest.name]: fest });
export const TEMPLATE_NAMES = Object.freeze(Object.keys(TEMPLATES));
export const DEFAULT_TEMPLATE = TEMPLATE_NAMES[0];
const LANGS = ['hi', 'en'];

export const fill = (line, values) => line.replace(/\{(\w+)\}/g, (all, k) => values[k] ?? all);
export const template = name => TEMPLATES[name] || TEMPLATES[DEFAULT_TEMPLATE];
const pickLang = (pair, lang) => pair[LANGS.includes(lang) ? lang : 'en'];
const names = (table, lang) => Object.fromEntries(Object.entries(table).map(([k, pair]) => [k, pickLang(pair, lang)]));

export function render(event, lang = event.lang) {
  const t = template(event.template), sessions = names(t.sessions, lang);
  return {
    name: t.name, label: pickLang(t.label, lang), words: { ...pickLang(t.words, lang) }, sessions, roles: names(t.roles, lang),
    schedule: (event.sessions || []).map(s => ({ ...s, label: s.name || sessions[s.type] })),
    facts: t.facts.map(f => ({ topic: f.topic, text: pickLang(f, lang) })),
    choices: TEMPLATE_NAMES.map(n => ({ name: n, label: pickLang(TEMPLATES[n].label, lang) }))
  };
}
