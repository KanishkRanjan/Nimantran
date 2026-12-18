import { test, after } from 'node:test'; import assert from 'node:assert/strict';
import { DeleteTableCommand } from '@aws-sdk/client-dynamodb';
import { store, details, dump } from '../core/setup.js';
import { listPlaces, putPlace, removePlace, loadDemo, checkPlace, positions, MAX_PLACES } from '../../src/maps/places.js';
import { DEMO_PLACES } from '../../src/maps/demo.js';
import { Problem } from '../../../src/wedding.js';

after(() => store.ddb.send(new DeleteTableCommand({ TableName: store.TABLE })));
const event = async () => (await store.createBook(details())).id;
const refused = (status, message) => e => e instanceof Problem && e.status === status && message.test(e.message);
const gate = (more = {}) => ({ id: 'gate-1', kind: 'gate', name: { en: 'Gate 1', hi: 'गेट 1' }, lat: 24.6, lng: 73.7, ...more });

test('hosts mark a gate, a lot and a landmark, stored as PLACE# items that expire with the event', async () => {
  const id = await event(); await putPlace(id, gate({ main: true })); await putPlace(id, { id: 'lot-1', kind: 'lot', name: 'Lot 1', lat: 24.61, lng: 73.71, gate: 'gate-1', stepFree: true });
  const mark = await putPlace(id, { kind: 'landmark', name: { en: 'Old banyan tree' }, lat: 24.62, lng: 73.72, note: 'Big and white-painted.' }); assert.match(mark.id, /^[a-z2-9]{8}$/);
  const items = await dump(id), meta = items.find(i => i.sk === 'META'), placed = items.filter(i => i.sk.startsWith('PLACE#'));
  assert.deepEqual(placed.map(i => i.sk).sort(), ['PLACE#gate-1', 'PLACE#lot-1', 'PLACE#' + mark.id].sort()); for (const i of placed) assert.equal(i.ttl, meta.ttl);
  const all = await listPlaces(id); assert.deepEqual(all.find(p => p.id === 'gate-1'), { id: 'gate-1', kind: 'gate', name: { en: 'Gate 1', hi: 'गेट 1' }, lat: 24.6, lng: 73.7, main: true, stepFree: false });
  assert.deepEqual(all.find(p => p.id === 'lot-1'), { id: 'lot-1', kind: 'lot', name: { en: 'Lot 1' }, lat: 24.61, lng: 73.71, gate: 'gate-1', stepFree: true });
  assert.deepEqual(all.find(p => p.id === mark.id).note, { en: 'Big and white-painted.' });
});

test('saving a place again replaces it, and the book itself is untouched', async () => {
  const id = await event(), before = (await dump(id)).find(i => i.sk === 'META');
  await putPlace(id, gate()); await putPlace(id, gate({ name: 'North gate', stepFree: true }));
  assert.deepEqual((await listPlaces(id)).map(p => [p.name.en, p.stepFree]), [['North gate', true]]); assert.deepEqual((await dump(id)).find(i => i.sk === 'META'), before);
});

test('a gate a lot leads to cannot be removed or turned into something else', async () => {
  const id = await event(); await putPlace(id, gate()); await putPlace(id, { id: 'lot-1', kind: 'lot', name: 'Lot 1', lat: 1, lng: 1, gate: 'gate-1' });
  await assert.rejects(removePlace(id, 'gate-1'), refused(409, /lot still leads/)); await assert.rejects(putPlace(id, gate({ kind: 'landmark' })), refused(409, /lot still leads/));
  await removePlace(id, 'lot-1'); await removePlace(id, 'gate-1'); assert.deepEqual(await listPlaces(id), []);
});

test('places are checked before they are saved', () => {
  const bad = (d, status, re) => assert.throws(() => checkPlace(d, []), refused(status, re));
  bad(null, 400, /Send a place/); bad(gate({ kind: 'shop' }), 400, /gate, a lot or a landmark/); bad(gate({ id: 'Gate 1' }), 400, /place id/);
  bad(gate({ name: '' }), 400, /Give a name/); bad(gate({ name: { hi: 'गेट' } }), 400, /in English/); bad(gate({ name: 'x'.repeat(61) }), 400, /up to 60/); bad(gate({ name: 5 }), 400, /as text/);
  bad(gate({ lat: 91 }), 400, /latitude/); bad(gate({ lng: '73' }), 400, /longitude/); bad(gate({ note: 'n'.repeat(141) }), 400, /up to 140/);
  bad({ kind: 'lot', name: 'Lot', lat: 1, lng: 1, gate: 'gate-9' }, 400, /which marked gate/);
});

test('an event holds a limited number of places', async () => {
  const id = await event(); await loadDemo(id); const room = MAX_PLACES - DEMO_PLACES.length;
  for (let i = 0; i < room; i++) await putPlace(id, { id: 'm' + i, kind: 'landmark', name: 'Mark', lat: 1, lng: 1 });
  await assert.rejects(putPlace(id, { id: 'one-more', kind: 'landmark', name: 'Mark', lat: 1, lng: 1 }), refused(409, /up to 60/)); await putPlace(id, gate());
});

test('the demo venue loads once, and again without duplicates', async () => {
  const id = await event(); await loadDemo(id); await loadDemo(id); assert.deepEqual((await listPlaces(id)).map(p => p.id).sort(), DEMO_PLACES.map(p => p.id).sort());
});

test('places are never written to an event that is gone, and go when it is erased', async () => {
  await assert.rejects(putPlace('nothinghere2', gate()), refused(404, /isn’t here/));
  const id = await event(); await loadDemo(id); await store.removeBook(id); assert.deepEqual(await dump(id), []); await assert.rejects(loadDemo(id), refused(404, /isn’t here/));
  await assert.rejects(removePlace(id, 'Bad Id'), refused(400, /which place/));
});

test('places read as named positions for shared pickups', () => {
  const p = positions(DEMO_PLACES); assert.deepEqual(p['Gate 2'], [73.7012, 24.5995]); assert.deepEqual(p['Lot B'], [73.702, 24.599]); assert.equal(Object.keys(p).length, DEMO_PLACES.length);
});
