import { test } from 'node:test'; import assert from 'node:assert/strict';
import { sign, verify } from '../ticket.js'; import { flightNumber, shape } from '../rsvp.js'; import { readback } from '../words.js';
import { SECRET, W, model, open, wait, sampleEvent } from './fakes.js';

const unanswered = (names = ['Nani', 'Dev']) => sampleEvent(names, null, { size: 2, rsvp: 'none' });
const rsvpTicket = guest => sign({ eventId: W, guestId: guest.id, purpose: 'rsvp' }, SECRET);
const trainTrip = { coming: 'yes', people: 3, mode: 'train', number: '१२९६३', leaves: '2026-12-26T19:00', arrives: '2026-12-27T07:40' };
async function run(t, home, script, { lang = 'hi', guest = home.guest(), ...more } = {}) {
  const brain = model(async m => { await script(m); m.finished = true; }), call = await open(t, { home, brain, ...more }), c = call.dial({ pass: rsvpTicket(guest), lang });
  for (let i = 0; i < 600 && !brain.finished && !brain.failed; i++) await wait(5);
  assert.equal(brain.failed, null); return { brain, c, logs: call.logs };
}
const heardThenSaid = async (m, words, answer) => { m.say(words, 200); await m.wait(350); m.user(answer); };

test('a Hindi rsvp call saves the reply, headcount, travel mode and train number', async t => {
  const home = unanswered(), out = {}; const { brain, c, logs } = await run(t, home, async m => {
    assert.ok(await m.until(e => e.textInput?.content === 'नमस्ते'));
    out.invite = await m.tool('get_invitation'); await heardThenSaid(m, out.invite.speak.hindi, 'हाँ जी, हम तीन लोग आएँगे, ट्रेन से');
    out.check = await m.tool('check_reply', trainTrip); await heardThenSaid(m, out.check.speak.hindi, 'हाँ जी, सही है');
    out.saved = await m.tool('save_reply'); m.say(out.saved.speak.hindi, 40);
  });
  assert.equal(out.invite.guest_name, 'Nani'); assert.match(out.invite.speak.hindi, /^मैं निमंत्रण हूँ, The family की ओर से बात कर रही एक AI सहायक।/); assert.match(out.invite.speak.english, /^This is Nimantran, an AI assistant calling on behalf of The family\./);
  assert.equal(out.check.saved, false); assert.match(out.check.speak.hindi, /3 लोग.*ट्रेन 12963.*शाम 7 बजे.*रेलवे स्टेशन.*सुबह 7 बजकर 40 मिनट.*क्या यह सही है/);
  assert.equal(out.saved.saved, true); const g = home.guest();
  assert.deepEqual([g.rsvp, g.size, g.trip.mode, g.trip.number, g.trip.drop, g.trip.dep, g.trip.arr], ['yes', 3, 'train', '12963', 'Station', '2026-12-26T19:00', '2026-12-27T07:40']);
  assert.equal((await c.seen('rsvp')).state, 'yes'); assert.equal(home.guest('Dev').rsvp, 'none');
  const tools = JSON.parse(JSON.stringify(brain.sent.find(e => e.promptStart).promptStart.toolConfiguration.tools)).map(x => x.toolSpec.name); assert.deepEqual(tools, ['get_invitation', 'check_reply', 'save_reply']);
  assert.match(brain.sent.find(e => e.textInput).textInput.content, /calling a guest on behalf of a family/);
  const kept = JSON.stringify(logs); for (const secret of ['Nani', '12963', 'हाँ', W, g.id]) assert.ok(!kept.includes(secret), secret);
});

test('a flight reply in English and a guest who can’t come are both saved', async t => {
  const home = unanswered(), said = [];
  await run(t, home, async m => {
    await m.tool('get_invitation'); await m.user('Yes, two of us, flight 6E 2134');
    said.push(await m.tool('check_reply', { coming: 'yes', people: 2, mode: 'flight', number: '6e-2134', leaves: '2026-12-26T14:00', arrives: '2026-12-26T15:20' }));
    await heardThenSaid(m, said[0].speak.english, 'Yes, that is right'); said.push(await m.tool('save_reply'));
  }, { lang: 'en' });
  assert.match(said[0].speak.english, /2 people are coming\. You travel by Flight 6E2134.*the airport/); assert.equal(said[1].saved, true);
  assert.deepEqual([home.guest().size, home.guest().trip.mode, home.guest().trip.number, home.guest().trip.drop], [2, 'flight', '6E2134', 'Airport']);
  const away = unanswered(['Asha']), no = [];
  await run(t, away, async m => { await m.tool('get_invitation'); no.push(await m.tool('check_reply', { coming: 'no', people: 4, mode: 'train', number: '12963' })); await heardThenSaid(m, no[0].speak.hindi, 'जी, सही है'); no.push(await m.tool('save_reply')); });
  assert.match(no[0].speak.hindi, /नहीं आ पाएँगे/); assert.equal(no[1].saved, true); assert.equal(away.guest().rsvp, 'no'); assert.equal(away.guest().trip, null);
});

test('another guest’s id from the model is ignored: only the ticket’s guest is saved', async t => {
  const home = unanswered(), other = home.guest('Dev'), out = [];
  await run(t, home, async m => {
    out.push(await m.tool('get_invitation', { guest_id: other.id, eventId: 'zzz' })); out.push(await m.tool('check_reply', { ...trainTrip, guest_id: other.id, guestId: other.id, eventId: 'zzz' }));
    await heardThenSaid(m, 'read back', 'हाँ'); out.push(await m.tool('save_reply', { guest_id: other.id, token: other.token }));
  });
  assert.equal(out[0].guest_name, 'Nani'); assert.equal(out[2].saved, true); assert.equal(home.guest().size, 3); assert.equal(home.guest('Dev').rsvp, 'none'); assert.equal(home.guest('Dev').trip, null);
});

test('a headcount out of range, a bad train or flight number, or bad times are asked again and never saved', async t => {
  const home = unanswered(), out = [];
  const bad = [{ people: 0 }, { people: 31 }, { people: 2.5 }, { people: 'many' }, { people: -1 }, { people: null }, { number: '1296' }, { number: '12963 12964' }, { number: 'rajdhani' }, { number: '' }, { mode: 'flight', number: '12345' }, { mode: 'flight', number: 'NV' }, { mode: 'ship' }, { leaves: 'tomorrow' }, { arrives: '2026-12-27' }, { arrives: '2026-12-26T18:00' }, { coming: 'maybe' }];
  await run(t, home, async m => {
    await m.tool('get_invitation');
    for (const change of bad) out.push(await m.tool('check_reply', { ...trainTrip, ...change }));
    m.user('हाँ'); out.push(await m.tool('save_reply'));
  });
  for (const r of out) assert.equal(r.saved, false); assert.ok(out.every(r => r.next && !r.speak));
  assert.equal(out.length, bad.length + 1); assert.match(out[0].next, /from 1 to 30/); assert.match(out[6].next, /5-digit train number/); assert.match(out[10].next, /flight number/); assert.match(out[12].next, /flight, train, bus or road/); assert.match(out[13].next, /when they leave/); assert.match(out[15].next, /after the departure/); assert.match(out[16].next, /whether they will be able to come/); assert.match(out.at(-1).next, /check_reply with the guest/);
  assert.equal(home.guest().rsvp, 'none');
});

test('nothing is saved before a read-back, before it was heard, or without a clear yes', async t => {
  const home = unanswered(), out = [];
  await run(t, home, async m => {
    out.push(await m.tool('save_reply')); await m.tool('get_invitation'); out.push(await m.tool('check_reply', trainTrip));
    m.user('हाँ'); out.push(await m.tool('save_reply'));
    m.say('मैं एक बार दोहरा देती हूँ', 120); await m.wait(220); out.push(await m.tool('save_reply'));
    for (const answer of ['नहीं, चार लोग', 'हाँ लेकिन ट्रेन बदल सकती है', 'हम्म', 'क्या?']) { out.push(await m.tool('check_reply', trainTrip)); await heardThenSaid(m, 'read back', answer); out.push(await m.tool('save_reply')); }
    out.push(await m.tool('check_reply', { ...trainTrip, people: 4 })); await heardThenSaid(m, 'read back', 'हाँ जी'); out.push(await m.tool('check_reply', trainTrip)); out.push(await m.tool('save_reply'));
  });
  const saves = out.filter((r, i) => ![1, 4, 6, 8, 10, 12, 13].includes(i)); assert.equal(saves.length, 8); assert.ok(saves.every(r => r.saved === false && r.next), JSON.stringify(saves));
  assert.match(out[0].next, /check_reply/); assert.match(out[2].next, /in full/); assert.match(out[5].next, /not clearly said yes/); assert.match(out[14].next, /in full/);
  assert.equal(home.guest().rsvp, 'none');
});

test('a reply made on the page during the call is not overwritten', async t => {
  const home = unanswered(); let r;
  await run(t, home, async m => {
    await m.tool('get_invitation'); const c = await m.tool('check_reply', trainTrip); await heardThenSaid(m, c.speak.hindi, 'हाँ');
    home.book.guestAct(home.guest().token, 'rsvp', { rsvp: 'no' }); r = await m.tool('save_reply');
  });
  assert.equal(r.saved, false); assert.match(r.next, /changed on the invitation page/); assert.equal(home.guest().rsvp, 'no');
});

test('the ticket picks the toolset: plan tools can’t save a reply, rsvp tools can’t confirm a plan', async t => {
  const home = sampleEvent(['Nani']), out = [];
  const brain = model(async m => { out.push(await m.tool('save_reply')); out.push(await m.tool('check_reply', trainTrip)); m.finished = true; }), call = await open(t, { home, brain }); call.dial();
  for (let i = 0; i < 300 && !brain.finished && !brain.failed; i++) await wait(5);
  assert.ok(out.every(r => r.saved === false)); assert.deepEqual(brain.sent.find(e => e.promptStart).promptStart.toolConfiguration.tools.map(x => x.toolSpec.name), ['get_plan', 'confirm_plan', 'ask_for_help']);
  const fresh = unanswered(), got = []; await run(t, fresh, async m => { got.push(await m.tool('confirm_plan', { option_id: 'o1' })); got.push(await m.tool('ask_for_help')); });
  assert.ok(got.every(r => r.saved === false)); assert.equal(fresh.guest().rsvp, 'none');
});

test('an rsvp ticket says so, and its purpose can’t be changed', () => {
  const now = Date.now(), ids = { eventId: W, guestId: 'guest234' }, r = sign({ ...ids, purpose: 'rsvp' }, SECRET, now), p = sign(ids, SECRET, now);
  assert.equal(verify(r, SECRET, now).purpose, 'rsvp'); assert.equal(verify(p, SECRET, now).purpose, 'plan'); assert.equal(p.split('.').length, 5);
  assert.equal(verify(r.replace('.rsvp.', '.'), SECRET, now), null); const parts = p.split('.'); assert.equal(verify([...parts.slice(0, 4), 'rsvp', parts[4]].join('.'), SECRET, now), null);
  assert.throws(() => sign({ ...ids, purpose: 'admin' }, SECRET));
});

test('the plan call also opens by saying it is an AI calling for the hosts', async t => {
  let p; const brain = model(async m => { p = await m.tool('get_plan'); m.finished = true; }), call = await open(t, { brain }); call.dial();
  for (let i = 0; i < 300 && !brain.finished && !brain.failed; i++) await wait(5);
  assert.match(p.speak.english, /^This is Nimantran, an AI assistant calling on behalf of The family\. Flight NV214 is cancelled/); assert.match(p.speak.hindi, /^मैं निमंत्रण हूँ, The family की ओर से/);
});

test('flight numbers and replies are checked before anything is read back', () => {
  for (const [said, want] of [['6E 2134', '6E2134'], ['nv-214', 'NV214'], ['AI 101', 'AI101'], ['ZZ101', 'ZZ101'], ['g8 ३४५', 'G8345']]) assert.equal(flightNumber(said), want, said);
  for (const said of ['12345', 'NV', 'NV12345', 'flight', '', null, 'A1']) assert.equal(flightNumber(said), '', String(said));
  assert.deepEqual(shape({ coming: 'yes', people: '३' }, null), { reply: { rsvp: 'yes', size: 3, trip: null } });
  const kept = { mode: 'bus', number: '', dep: '2026-12-26T08:00', arr: '2026-12-26T12:00', drop: 'Bus stand' }; assert.equal(shape({ coming: 'yes', people: 2 }, kept).reply.trip, kept);
  assert.deepEqual(shape({ coming: 'yes', people: 2, mode: 'road', number: 'XX', leaves: '2026-12-26T08:00', arrives: '2026-12-26T12:00' }, null).reply.trip, { mode: 'road', number: '', dep: '2026-12-26T08:00', arr: '2026-12-26T12:00', drop: 'Gate' });
  assert.equal(shape({ coming: 'yes', people: 2, mode: 'bus', leaves: '2026-12-26T08:00', arrives: '2026-12-26T12:00' }, null).reply.trip.drop, 'Bus stand');
  assert.match(readback({ rsvp: 'yes', size: 1, trip: null }).english, /1 person is coming\. You will tell the family how you are travelling later\./); assert.match(readback({ rsvp: 'yes', size: 1, trip: null }).hindi, /1 व्यक्ति/);
  assert.match(readback({ rsvp: 'yes', size: 2, trip: kept }).english, /Bus.*the bus stand/);
});
