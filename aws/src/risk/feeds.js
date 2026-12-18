export const SACHET = { name: 'SACHET (NDMA CAP alerts)', url: 'https://sachet.ndma.gov.in/cap_public_website/rss/rss_india.xml' };
export const GDACS = { name: 'GDACS cyclone alerts', url: 'https://www.gdacs.org/gdacsapi/api/events/geteventlist/SEARCH?eventlist=TC' };
export const MAX_ALERTS = 80, CYCLONE_RADIUS_KM = 500;

const KINDS = [['cyclone', /cyclon|depression|storm surge/i], ['flood', /flood|cloudburst/i], ['rain', /rain/i], ['fog', /fog/i], ['snow', /snow|avalanche|\bice\b|icy/i], ['cold', /cold wave|cold day|frost/i]];
export const kindOf = text => KINDS.find(([, re]) => re.test(text))?.[0] || null;

const tag = (xml, name) => xml.match(new RegExp(`<cap:${name}>([^<]*)</cap:${name}>`))?.[1]?.trim() || '';
const unescape = s => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'");

export const capLinks = html => [...html.matchAll(/href="(https:\/\/sachet\.ndma\.gov\.in\/cap_public_website\/FetchXMLFile\?identifier=\d+)"/g)].map(m => unescape(m[1]));

export function areasOf(headline, areaDesc) {
  const over = headline.match(/\bover\s+(.+?)(?:\s+in\s+(?:next|night|the)\b|\.|$)/i)?.[1] || '';
  return [...over.split(/,|\band\b/), areaDesc].map(s => s.replace(/\s+districts?\b.*$/i, '').trim()).filter(s => s && !/^\d/.test(s));
}

export function parseCap(xml, url, checked) {
  const event = tag(xml, 'event'), headline = unescape(tag(xml, 'headline')), kind = kindOf(`${event} ${headline}`);
  if (!kind || tag(xml, 'status') !== 'Actual') return null;
  return { id: tag(xml, 'identifier'), kind, severity: tag(xml, 'severity'), headline, areas: areasOf(headline, unescape(tag(xml, 'areaDesc'))), onset: tag(xml, 'onset') || tag(xml, 'effective') || tag(xml, 'sent'), expires: tag(xml, 'expires') || null, url, source: { ...SACHET, checked } };
}

const utc = t => t && !/[zZ]|[+-]\d\d:\d\d$/.test(t) ? t + 'Z' : t;
const GDACS_SEVERITY = { Red: 'Extreme', Orange: 'Severe', Green: 'Moderate' };
export function parseGdacs(json, checked) {
  return (json.features || []).filter(f => f.properties?.eventtype === 'TC' && f.geometry?.type === 'Point').map(f => {
    const p = f.properties, [lon, lat] = f.geometry.coordinates;
    return { id: `GDACS-${p.eventid}-${p.episodeid}`, kind: 'cyclone', severity: GDACS_SEVERITY[p.alertlevel] || 'Moderate', headline: `${p.name || p.eventname} (GDACS ${p.alertlevel} alert)`, areas: [], lat, lon, radiusKm: CYCLONE_RADIUS_KM, onset: utc(p.fromdate), expires: utc(p.todate) || null, url: p.url?.report || GDACS.url, source: { ...GDACS, checked } };
  });
}
