export const NOW = Date.parse('2026-12-20T10:00:00+05:30');

export const leg = more => ({ mode: 'road', dep: '2026-03-10T08:00', arr: '2026-03-10T12:00', from: 'Mumbai', to: 'Hyderabad', ...more });

const source = { name: 'SACHET (NDMA CAP alerts)', url: 'https://sachet.ndma.gov.in/cap_public_website/rss/rss_india.xml', checked: '2026-12-20T04:00:00.000Z' };
export const alert = more => ({ id: 'IN-1', kind: 'rain', severity: 'Severe', headline: 'Heavy rainfall is very likely at isolated places over Chennai, Tiruvallur in next 24 hours.', areas: ['Chennai', 'Tiruvallur'], onset: '2026-12-20T08:00:00+05:30', expires: '2026-12-22T08:00:00+05:30', url: 'https://sachet.ndma.gov.in/cap_public_website/FetchXMLFile?identifier=1', source, ...more });

export const alerts = (...items) => ({ pulled: '2026-12-20T04:00:00.000Z', items, failed: [] });

export function fakeFetch(pages) {
  const calls = [];
  const fetch = async url => {
    calls.push(url);
    const page = typeof pages === 'function' ? pages(url, calls.length) : pages[url];
    if (page === undefined) return { ok: false, status: 404, text: async () => '', json: async () => ({}) };
    const { status = 200, body } = typeof page === 'object' && 'body' in page ? page : { body: page };
    const text = typeof body === 'string' ? body : JSON.stringify(body);
    return { ok: status < 400, status, text: async () => text, json: async () => JSON.parse(text) };
  };
  return Object.assign(fetch, { calls });
}

export function fakeS3(objects = {}) {
  const store = new Map(Object.entries(objects)), puts = [];
  return {
    store, puts,
    get: async (bucket, key) => store.get(`${bucket}/${key}`) ?? null,
    put: async (bucket, key, body, meta) => { puts.push({ bucket, key, meta }); store.set(`${bucket}/${key}`, body); }
  };
}

export const capXml = ({ event = 'Heavy Rain', severity = 'Severe', headline = 'Heavy rainfall is very likely at isolated places over Chennai, Tiruvallur and Chengalpattu in next 24 hours.', status = 'Actual', expires = '2026-12-21T08:00:00+05:30' } = {}) => `<cap:alert xmlns:cap="urn:oasis:names:tc:emergency:cap:1.2">
<cap:identifier>IN-42_1</cap:identifier><cap:sender>IMD-Chennai</cap:sender><cap:sent>2026-12-20T09:00:00+05:30</cap:sent><cap:status>${status}</cap:status>
<cap:info><cap:event>${event}</cap:event><cap:severity>${severity}</cap:severity><cap:onset>2026-12-20T09:00:00+05:30</cap:onset><cap:expires>${expires}</cap:expires>
<cap:headline>${headline}</cap:headline><cap:area><cap:areaDesc>3 districts of Tamil Nadu</cap:areaDesc></cap:area></cap:info></cap:alert>`;

export const sachetPage = ids => `<html><body><dl>${ids.map(id => `<dd><a href="https://sachet.ndma.gov.in/cap_public_website/FetchXMLFile?identifier=${id}">headline ${id}</a></dd>`).join('')}</dl></body></html>`;

export const gdacsCyclone = (lon = 84.5, lat = 19.5, alertlevel = 'Orange') => ({ type: 'FeatureCollection', features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: [lon, lat] }, properties: { eventtype: 'TC', eventid: 1001, episodeid: 3, name: 'Tropical Cyclone ZZ-26', alertlevel, fromdate: '2026-12-19T00:00:00', todate: '2026-12-23T00:00:00', url: { report: 'https://www.gdacs.org/report.aspx?eventid=1001&eventtype=TC' } } }, { type: 'Feature', geometry: { type: 'Point', coordinates: [0, 0] }, properties: { eventtype: 'EQ', eventid: 2 } }] });

export const WMO_CAP = 'https://severeweather.wmo.int/cap/zz-london-1.xml';
export const wmoPage = (...urls) => `<html><body>${urls.map(u => `<a href="${u}">alert</a>`).join('')}</body></html>`;
export const wmoCap = ({ event = 'Flood warning', severity = 'Severe', status = 'Actual', headline = 'Flooding possible across Greater London', areaDesc = 'Greater London' } = {}) => `<alert xmlns="urn:oasis:names:tc:emergency:cap:1.2"><identifier>ZZ-LDN-1</identifier><sent>2026-12-20T09:00:00+00:00</sent><status>${status}</status><info><event>${event}</event><severity>${severity}</severity><onset>2026-12-26T00:00:00+00:00</onset><expires>2026-12-28T00:00:00+00:00</expires><headline>${headline}</headline><area><areaDesc>${areaDesc}</areaDesc></area></info></alert>`;
