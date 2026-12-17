import { test } from 'node:test'; import assert from 'node:assert/strict'; import { execFileSync } from 'node:child_process';
import { CHECKED, SOURCES, TRAINS, fogCheck, trainNumber } from '../web/fog.js';
const go = (number, date, time = '10:00', mode = 'train') => fogCheck({ mode, number, dep: `${date}T${time}` });
const status = (...a) => go(...a)?.status ?? null;
const weekday = s => new Date(s + 'T00:00Z').getUTCDay();

test('every entry is well formed and has at least two sources', () => {
  assert.match(CHECKED, /^\d{4}-\d\d-\d\d$/); assert.equal(new Set(TRAINS.map(t => t.number)).size, TRAINS.length);
  for (const t of TRAINS) {
    assert.match(t.number, /^\d{5}$/); assert.ok(t.name.includes('–'), t.number);
    for (const d of [t.from, t.to]) { assert.equal(new Date(d + 'T00:00Z').toISOString().slice(0, 10), d); assert.ok(d >= '2026-12-01' && d <= '2027-03-02', t.number); }
    assert.ok(t.from < t.to, t.number); assert.ok(Number.isInteger(t.nights) && t.nights >= 0 && t.nights <= 3, t.number);
    assert.ok(new Set(t.sources).size >= 2 && t.sources.every(s => s?.startsWith('https://')) && t.source === t.sources[0], t.number);
    assert.equal(t.kind, t.cut ? 'shortened' : 'cancelled');
    // A mistyped date or weekday shows up here: the notices always start and end on a cancelled day.
    if (t.days) assert.ok(t.days.length && t.days.every(d => d >= 0 && d <= 6) && t.days.includes(weekday(t.from)) && t.days.includes(weekday(t.to)), t.number);
  }
  const used = new Set(TRAINS.flatMap(t => t.sources)); assert.ok(Object.values(SOURCES).every(u => used.has(u)));
});
test('a day train is cancelled from its first to its last date', () => {
  assert.deepEqual(['2026-11-30', '2026-12-01', '2027-02-28', '2027-03-01'].map(d => status('14541', d)), [null, 'cancelled', 'cancelled', null]);
  assert.deepEqual(['2026-12-01', '2026-12-02', '2027-03-01', '2027-03-02'].map(d => status('14542', d)), [null, 'cancelled', 'cancelled', null]);
});
test('an overnight train is only possible at the edges, where the boarding day could belong to another run', () => {
  // 14003 leaves Malda Town from 5 Dec to 2 Mar and arrives the next day.
  assert.deepEqual(['2026-12-04', '2026-12-05', '2026-12-06', '2027-03-02', '2027-03-03', '2027-03-04'].map(d => status('14003', d)), [null, 'possible', 'cancelled', 'cancelled', 'possible', null]);
  assert.deepEqual(go('14003', '2027-03-03').starts, ['2027-03-02']);
});
test('weekday rules: certain for day trains, possible for overnight ones', () => {
  // 11109 is off on Saturdays and Sundays, and arrives the same day.
  assert.deepEqual(['2026-12-18', '2026-12-19', '2026-12-20', '2026-12-21'].map(d => status('11109', d)), [null, 'cancelled', 'cancelled', null]);
  // 12505 is off on Sundays and Wednesdays, and arrives the next day.
  assert.deepEqual(['2026-12-19', '2026-12-20', '2026-12-21', '2026-12-22'].map(d => status('12505', d)), [null, 'possible', 'possible', null]);
  assert.equal(go('12505', '2026-12-20').kind, 'cancelled');
  // 15909 takes three nights: its Saturday run can be boarded until Tuesday.
  assert.deepEqual(['2026-12-18', '2026-12-19', '2026-12-22', '2026-12-23'].map(d => status('15909', d)), [null, 'possible', 'possible', null]);
});
test('a shortened train says which part is cut', () => {
  const r = go('14681', '2026-12-20'); assert.equal(r.status, 'shortened'); assert.equal(r.cut, 'Ambala Cantt to Jalandhar City');
  const p = go('12177', '2026-12-04'); assert.equal(p.status, 'possible'); assert.equal(p.kind, 'shortened');
});
test('a renumbered train is found under both numbers', () => { assert.equal(status('12207', '2027-01-20'), 'cancelled'); assert.equal(status('14695', '2027-01-20'), 'cancelled'); });
test('dates are Indian dates, whatever the clock or time zone', () => {
  for (const time of ['00:00', '05:29', '05:31', '23:59']) { assert.equal(status('14541', '2026-12-01', time), 'cancelled'); assert.equal(status('14541', '2026-11-30', time), null); }
  const code = `import('${new URL('../web/fog.js', import.meta.url)}').then(({ fogCheck: f }) => console.log(['2026-11-30T23:59', '2026-12-01T00:00', '2027-02-28T23:59', '2027-03-01T00:00'].map(dep => f({ mode: 'train', number: '14541', dep })?.status)))`;
  for (const TZ of ['America/Los_Angeles', 'Asia/Kolkata', 'Pacific/Auckland']) assert.equal(execFileSync(process.execPath, ['-e', code], { env: { ...process.env, TZ, NO_COLOR: '1' } }).toString().trim(), "[ undefined, 'cancelled', 'cancelled', undefined ]");
});
test('numbers are read however they are typed', () => {
  for (const n of ['14541', '14541 ', ' 14 541', '14-541', 14541, 'Train no. 14541', '14541 2A', '१४५४१']) assert.equal(status(n, '2026-12-20'), 'cancelled', String(n));
  for (const n of ['', null, undefined, '1454', '145411', '14541/14542', 'Intercity']) { assert.equal(trainNumber(n), ''); assert.equal(status(n, '2026-12-20'), null); }
});
test('other modes, other trains and broken dates give null', () => {
  for (const mode of ['flight', 'bus', 'road', undefined]) assert.equal(fogCheck({ mode, number: '14541', dep: '2026-12-20T10:00' }), null);
  assert.equal(status('12963', '2026-12-26'), null); assert.equal(fogCheck(null), null); assert.equal(fogCheck(), null);
  for (const dep of [undefined, '', '2026-12-20', '2026-13-40T10:00', '20 Dec']) assert.equal(fogCheck({ mode: 'train', number: '14541', dep }), null);
});
