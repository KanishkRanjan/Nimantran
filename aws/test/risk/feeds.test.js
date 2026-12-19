import test from 'node:test';
import assert from 'node:assert/strict';
import { capLinks, parseCap, parseGdacs, parseWmo, wmoLinks, areasOf, kindOf, SACHET, GDACS, WMO } from '../../src/risk/feeds.js';
import { io, pull } from '../../src/risk/pull.js';
import { NOW, fakeFetch, fakeS3, capXml, sachetPage, gdacsCyclone, WMO_CAP, wmoPage, wmoCap } from './fakes.js';

const CAP = id => `https://sachet.ndma.gov.in/cap_public_website/FetchXMLFile?identifier=${id}`;

test('SACHET: the alert links are read from the feed page', () => assert.deepEqual(capLinks(sachetPage([11, 12])), [CAP(11), CAP(12)]));

test('SACHET: a CAP alert becomes kind, severity, places and times, with its own link', () => {
  const a = parseCap(capXml(), CAP(42), '2026-12-20');
  assert.deepEqual({ kind: a.kind, severity: a.severity, onset: a.onset, expires: a.expires, url: a.url }, { kind: 'rain', severity: 'Severe', onset: '2026-12-20T09:00:00+05:30', expires: '2026-12-21T08:00:00+05:30', url: CAP(42) });
  assert.deepEqual(a.areas, ['Chennai', 'Tiruvallur', 'Chengalpattu']);
  assert.equal(a.source.name, SACHET.name);
});

test('SACHET: tests, exercises and kinds we do not score are dropped', () => {
  assert.equal(parseCap(capXml({ status: 'Exercise' }), CAP(1), 'x'), null);
  assert.equal(parseCap(capXml({ event: 'Earthquake', headline: 'Tremor felt' }), CAP(1), 'x'), null);
});

test('hazard words map to kinds', () => {
  assert.deepEqual(['Cyclonic storm', 'Deep Depression', 'Flash flood', 'Heavy Rain', 'Dense Fog', 'Avalanche', 'Cold Wave', 'Ground frost', 'Heat wave'].map(kindOf), ['cyclone', 'cyclone', 'flood', 'rain', 'fog', 'snow', 'cold', 'cold', null]);
});

test('places are read from "over ..." and the area name', () => {
  assert.deepEqual(areasOf('Dense Fog is possible to occur at isolated places over Ambala, Karnal and Panipat in night/morning hours.', 'Haryana'), ['Ambala', 'Karnal', 'Panipat', 'Haryana']);
  assert.deepEqual(areasOf('Cold day conditions likely over Tehri Garhwal in next 24 hours.', '7 districts of Haryana'), ['Tehri Garhwal']);
});

test('GDACS: only cyclones are kept, with a position, a radius and UTC times', () => {
  const [c, ...rest] = parseGdacs(gdacsCyclone(), '2026-12-20');
  assert.equal(rest.length, 0);
  assert.deepEqual({ lat: c.lat, lon: c.lon, radiusKm: c.radiusKm, severity: c.severity, onset: c.onset }, { lat: 19.5, lon: 84.5, radiusKm: 500, severity: 'Severe', onset: '2026-12-19T00:00:00Z' });
});

const WMO_PAGES = { [WMO.url]: wmoPage(WMO_CAP), [WMO_CAP]: wmoCap() };
const setup = pages => { const s3 = fakeS3(); Object.assign(io, { fetch: fakeFetch(pages), now: () => NOW, bucket: () => 'risk-bucket', put: s3.put }); return s3; };

test('the puller writes both feeds into one alerts file', async () => {
  const s3 = setup({ [SACHET.url]: sachetPage([42, 43]), [CAP(42)]: capXml(), [CAP(43)]: capXml({ status: 'Test' }), [GDACS.url]: { body: gdacsCyclone() }, ...WMO_PAGES });
  const out = await pull();
  assert.deepEqual(out.items.map(a => a.kind), ['rain', 'cyclone', 'flood']); assert.deepEqual(out.failed, []);
  assert.deepEqual(s3.puts.map(p => p.key), ['alerts/latest.json']);
  assert.equal(JSON.parse(s3.store.get('risk-bucket/alerts/latest.json')).pulled, new Date(NOW).toISOString());
});

test('one feed down still saves the other, and names the one that failed', async () => {
  const s3 = setup({ [SACHET.url]: sachetPage([42]), [CAP(42)]: capXml() });
  const out = await pull();
  assert.equal(out.items.length, 1); assert.deepEqual(out.failed.map(f => f.feed), [GDACS.name, WMO.name]); assert.equal(s3.puts.length, 1);
});

test('both feeds down keeps the last good alerts file', async () => {
  const s3 = setup({});
  const out = await pull();
  assert.equal(out.failed.length, 3); assert.equal(s3.puts.length, 0);
});

test('pulling twice gives the same file', async () => {
  const pages = { [SACHET.url]: sachetPage([42, 42]), [CAP(42)]: capXml(), [GDACS.url]: { body: gdacsCyclone() }, ...WMO_PAGES };
  const s3 = setup(pages); await pull(); const once = s3.store.get('risk-bucket/alerts/latest.json'); await pull();
  assert.equal(s3.store.get('risk-bucket/alerts/latest.json'), once);
  assert.equal(JSON.parse(once).items.length, 3);
});

test('WMO: a CAP alert without a prefix becomes kind, severity, places and times', () => {
  assert.deepEqual(wmoLinks(wmoPage(WMO_CAP)), [WMO_CAP]);
  const a = parseWmo(wmoCap(), WMO_CAP, '2026-12-20');
  assert.deepEqual({ kind: a.kind, severity: a.severity, areas: a.areas, expires: a.expires, source: a.source.name, url: a.url }, { kind: 'flood', severity: 'Severe', areas: ['Greater London'], expires: '2026-12-28T00:00:00+00:00', source: WMO.name, url: WMO_CAP });
  assert.equal(parseWmo(wmoCap({ status: 'Test' }), WMO_CAP, 'x'), null);
});

test('GDACS: a flood event is a flood alert with a smaller radius than a cyclone', () => {
  const fl = { type: 'FeatureCollection', features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: [-0.13, 51.5] }, properties: { eventtype: 'FL', eventid: 7, episodeid: 1, name: 'Flood ZZ', alertlevel: 'Orange', fromdate: '2026-12-26T00:00:00', todate: '2026-12-28T00:00:00' } }] };
  const [a] = parseGdacs(fl, 'x');
  assert.deepEqual({ kind: a.kind, radiusKm: a.radiusKm, severity: a.severity }, { kind: 'flood', radiusKm: 100, severity: 'Severe' });
});
