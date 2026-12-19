import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import { SACHET, GDACS, WMO, MAX_ALERTS, capLinks, parseCap, parseGdacs, wmoLinks, parseWmo } from './feeds.js';
import { KEYS } from './data.js';

let s3;
export const io = {
  fetch: (...a) => fetch(...a),
  now: () => Date.now(),
  bucket: () => process.env.RISK_BUCKET,
  put: (Bucket, Key, Body) => (s3 ||= new S3Client({})).send(new PutObjectCommand({ Bucket, Key, Body, ContentType: 'application/json' }))
};

const text = async url => { const r = await io.fetch(url); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.text(); };

async function sachet(checked) {
  const links = capLinks(await text(SACHET.url)).slice(0, MAX_ALERTS);
  const alerts = await Promise.all(links.map(async url => { try { return parseCap(await text(url), url, checked); } catch { return null; } }));
  return alerts.filter(Boolean);
}
async function wmo(checked) {
  const links = wmoLinks(await text(WMO.url)).slice(0, MAX_ALERTS);
  const alerts = await Promise.all(links.map(async url => { try { return parseWmo(await text(url), url, checked); } catch { return null; } }));
  return alerts.filter(Boolean);
}
const gdacs = async checked => parseGdacs(JSON.parse(await text(GDACS.url)), checked);

export async function pull() {
  const pulled = new Date(io.now()).toISOString(), items = [], failed = [];
  for (const [feed, run] of [[SACHET, sachet], [GDACS, gdacs], [WMO, wmo]]) {
    try { items.push(...await run(pulled)); } catch (e) { failed.push({ feed: feed.name, error: e?.name || 'Error' }); }
  }
  const out = { pulled, items: [...new Map(items.map(a => [a.id, a])).values()], failed };
  if (failed.length < 3) await io.put(io.bucket(), KEYS.alerts, JSON.stringify(out));
  return out;
}

export async function handler() {
  const { items, failed } = await pull();
  console.log(JSON.stringify({ event: 'risk.alerts.pulled', alerts: items.length, failed: failed.map(f => f.feed) }));
  return { alerts: items.length, failed: failed.length };
}
