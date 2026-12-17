// Runs the whole backend journey against a real address, then erases the test book.
// npm run smoke                       checks http://localhost:4321 (start it with npm run dev)
// npm run smoke -- https://your-site  checks a live site
const B = (process.argv[2] || 'http://localhost:4321').replace(/\/$/, '');
let failed = 0; const check = (name, ok, got = '') => { if (!ok) failed++; console.log(ok ? 'PASS' : 'FAIL', name, ok ? '' : JSON.stringify(got)); };
const call = async (path, token, body) => { const r = await fetch(B + path, { method: body ? 'POST' : 'GET', headers: { ...(body && { 'content-type': 'application/json' }), ...(token && { authorization: 'Bearer ' + token }) }, body: body && JSON.stringify(body) }); return { status: r.status, body: await r.json().catch(() => null) }; };
const ist = h => new Date(Date.now() + h * 3600e3 + 330 * 60e3).toISOString().slice(0, 16);

// A brand new deploy takes a moment to reach every location.
let h; for (let i = 0; i < 15; i++) { h = await call('/api/health'); if (h.status === 200) break; await new Promise(r => setTimeout(r, 2000)); }
check('storage writes and reads back', h.body?.ok, h);

const start = ist(72), details = { one: 'Test', two: 'Book', host: 'Smoke test', hostPhone: '', venue: 'Hall', city: 'Udaipur', start, lang: 'en' };
const made = await call('/api/weddings', null, details); check('creates a book', made.status === 200, made); if (made.status !== 200) process.exit(1);
const { id, key } = made.body, host = (type, data) => call('/api/w/' + id, key, type && { type, data }), guest = (t, type, data) => call('/api/g/' + id, t, type && { type, data });
try {
  const trip = { mode: 'flight', number: 'ZZ 101', dep: ist(24), arr: ist(26), drop: 'Airport' };
  let r = await host('guests.add', { guests: [{ name: 'Nani', size: 2, elder: true, rsvp: 'yes', trip }, { name: 'Dev', size: 3, rsvp: 'yes', trip }, { name: 'New', size: 1 }] });
  check('adds guests', r.body?.guests?.length === 3, r); const g = n => r.body.guests.find(x => x.name === n), key1 = g('Nani').key;
  check('never returns the stored key', !JSON.stringify(r.body).includes('keyHash'));
  check('wrong family key refused', (await call('/api/w/' + id, 'a'.repeat(32))).status === 404);
  check('wrong guest key refused', (await guest('a'.repeat(20))).status === 404);
  check('guest link can’t open the family book', (await call('/api/w/' + id, g('Dev').token)).status === 404);
  check('old date refused', (await host('wedding.save', { ...details, start: '2020-01-01T10:00' })).status === 400);
  check('empty data refused cleanly', (await host('guest.save', null)).status === 404);
  check('guest replies', (await guest(g('New').token, 'rsvp', { rsvp: 'yes', size: 2, trip: { ...trip, number: 'ZZ 102' } })).body?.guest?.rsvp === 'yes');
  r = await host('replan.draft', { key: key1, options: [{ label: 'Train', mode: 'train', number: '12963', dep: ist(25), arr: ist(37), drop: 'Station', seats: 6, changes: 0 }] });
  check('drafts a plan', r.body?.replans?.[0]?.affected?.length === 2, r); r = await host('replan.approve', { id: r.body.replans[0].id });
  check('approves the plan', g('Nani').plan?.option === 'o1' && g('Dev').plan?.option === 'o1', r);
  check('guest confirms', (await guest(g('Nani').token, 'confirm', { option: 'o1' })).body?.plan?.state === 'confirmed');
  await guest(g('Dev').token, 'rsvp', { rsvp: 'yes', size: 5, trip }); r = await host();
  check('a family that grows can’t oversell the train', g('Dev').plan?.state === 'help' && r.body.replans[0].used.o1 === 2, r);
  // Three households race for one free set of 3 seats.
  await host('guests.add', { guests: [1, 2, 3, 4].map(n => ({ name: 'R' + n, size: 3, rsvp: 'yes', trip: { ...trip, number: 'ZZ 103' } })) });
  r = await host('replan.draft', { key: key1.replace('ZZ101', 'ZZ103'), options: [{ label: 'Bus', mode: 'bus', number: '', dep: ist(25), arr: ist(37), drop: 'Bus stand', seats: 3, changes: 0 }] }); r = await host('replan.approve', { id: r.body.replans.find(x => x.status === 'draft').id });
  const held = r.body.guests.find(x => /^R/.test(x.name) && x.plan?.option); await guest(held.token, 'help');
  const race = await Promise.all(r.body.guests.filter(x => /^R/.test(x.name) && x.id !== held.id).map(x => host('plan.assign', { id: x.id, option: 'o1' })));
  check('only one of three racing for the last seats wins', race.filter(x => x.status === 200).length === 1 && race.filter(x => x.status === 409).length === 2, race.map(x => x.status));
} finally {
  check('erases the book', (await host('wedding.delete')).body?.deleted); check('erased book is gone', (await host()).status === 404);
}
console.log(failed ? failed + ' failed' : 'All good'); process.exit(failed ? 1 : 0);
