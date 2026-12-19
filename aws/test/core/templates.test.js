import { test } from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
import { render, fill, TEMPLATES, TEMPLATE_NAMES, DEFAULT_TEMPLATE } from '../../src/templates/index.js';
import { Book, Problem, SESSION_TYPES, ROLES } from '../../../src/event.js';

const NOW = Date.parse('2026-12-20T09:00:00+05:30'), SECOND = TEMPLATE_NAMES.find(n => n !== DEFAULT_TEMPLATE);
const event = { title: 'Asha and Ravi', venue: 'Lake Garden', city: 'Udaipur', lang: 'hi', hosts: [{ name: 'Mehta family', phone: '' }], sessions: [{ type: 'daytime', start: '2026-12-26T11:00' }, { type: 'evening', start: '2026-12-26T19:00' }, { type: 'main', start: '2026-12-27T17:00', place: 'Temple lawn' }] };
const book = () => { const m = new Map(); const b = new Book({ get: k => structuredClone(m.get(k)), put: (k, v) => m.set(k, structuredClone(v)), delete: k => m.delete(k), list: p => [...m].filter(([k]) => k.startsWith(p)).map(([, v]) => structuredClone(v)) }, () => NOW); b.create(event, 'e1', 'secret'); return b; };
const editable = ({ id, keyHash, created, start, ...m }) => m;

test('the same event rendered with both templates gives different words and sessions', () => {
  for (const lang of ['hi', 'en']) {
    const a = render({ ...event, template: DEFAULT_TEMPLATE }, lang), b = render({ ...event, template: SECOND }, lang);
    assert.notEqual(a.label, b.label);
    for (const key of Object.keys(a.words)) assert.notEqual(a.words[key], b.words[key], `${lang} ${key}`);
    assert.deepEqual(a.schedule.map(s => s.start), b.schedule.map(s => s.start));
    a.schedule.forEach((s, i) => assert.notEqual(s.label, b.schedule[i].label, `${lang} ${s.type}`));
    assert.notDeepEqual(a.roles, b.roles); assert.notDeepEqual(a.facts, b.facts);
  }
});

test('every template names each session type and role in Hindi and English, with the same word keys and some helpline facts', () => {
  const keys = Object.keys(TEMPLATES[DEFAULT_TEMPLATE].words.en).sort();
  for (const [name, t] of Object.entries(TEMPLATES)) {
    assert.equal(t.name, name);
    for (const lang of ['hi', 'en']) {
      assert.deepEqual(Object.keys(t.words[lang]).sort(), keys, `${name} ${lang}`);
      for (const type of SESSION_TYPES) assert.ok(t.sessions[type]?.[lang], `${name} ${type} ${lang}`);
      for (const role of ROLES) assert.ok(t.roles[role]?.[lang], `${name} ${role} ${lang}`);
      assert.ok(t.label[lang]);
    }
    assert.ok(t.facts.length >= 3); for (const f of t.facts) assert.ok(f.topic && f.en && f.hi && /[\u0900-\u097F]/.test(f.hi), `${name} ${f.topic}`);
    for (const lang of ['hi', 'en']) for (const v of Object.values(t.words[lang])) assert.ok(!/\{(?!title\}|host\}|route\})/.test(v), v);
  }
  assert.equal(fill('{title} by {host}', { title: 'A' }), 'A by {host}');
});

test('a host’s own session name wins over the template’s', () => {
  const s = render({ ...event, template: SECOND, sessions: [{ type: 'evening', name: 'DJ night', start: '2026-12-26T19:00' }] }, 'en').schedule;
  assert.equal(s[0].label, 'DJ night');
});

test('switching the control room to the second template changes its wording and schedule, with no code change', () => {
  const b = book(), before = b.hostView(), token = (b.act('guests.add', { guests: [{ name: 'Guest', size: 1 }] }), b.guests()[0].token), guestBefore = b.guestView(token);
  assert.equal(before.event.template, DEFAULT_TEMPLATE);
  b.act('event.save', { ...editable(b.meta), template: SECOND }); const after = b.hostView(), guestAfter = b.guestView(token);
  assert.equal(after.event.template, SECOND); assert.deepEqual(after.event.sessions, before.event.sessions);
  for (const lang of ['hi', 'en']) {
    assert.notEqual(after.template[lang].words.invite, before.template[lang].words.invite);
    assert.notDeepEqual(after.template[lang].schedule.map(s => s.label), before.template[lang].schedule.map(s => s.label));
    assert.notEqual(guestAfter.template[lang].words.thanks, guestBefore.template[lang].words.thanks);
  }
  assert.ok(!('facts' in guestAfter.template.en) && !JSON.stringify(guestAfter).includes('secret'));
  b.act('event.save', { ...editable(b.meta), template: DEFAULT_TEMPLATE }); assert.deepEqual(b.hostView().template, before.template);
});

test('a new event starts on the first template, keeps its template when saved without one, and refuses one that doesn’t exist', () => {
  const b = book(); assert.equal(b.meta.template, DEFAULT_TEMPLATE);
  b.act('event.save', { ...editable(b.meta), template: SECOND }); b.act('event.save', { ...editable(b.meta), template: undefined }); assert.equal(b.meta.template, SECOND);
  assert.throws(() => b.act('event.save', { ...editable(b.meta), template: 'meetup' }), e => e instanceof Problem && e.status === 400);
});

test('only the first template uses marriage words', () => {
  const others = TEMPLATE_NAMES.filter(n => n !== DEFAULT_TEMPLATE);
  assert.ok(others.length >= 1);
  for (const name of others) assert.doesNotMatch(readFileSync(new URL(`../../src/templates/${name}.js`, import.meta.url), 'utf8'), new RegExp(['wed' + 'ding', 'shaadi', 'शादी', 'विवाह', 'baraat', 'mehendi', 'bride', 'dulha'].join('|'), 'i'), name);
});
