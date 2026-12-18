import { io } from './io.js';

const GDELT = 'https://api.gdeltproject.org/api/v2/doc/doc';
const GDELT_QUERY = '(fog OR strike OR cancelled OR closed OR flood OR cyclone OR accident) (flight OR train OR highway OR airport) sourcecountry:IN sourcelang:english';
export const RSS = [
  'https://www.thehindu.com/news/national/feeder/default.rss',
  'https://indianexpress.com/section/india/feed/',
  'https://www.hindustantimes.com/feeds/rss/india-news/rssfeed.xml',
  'https://pib.gov.in/RssMain.aspx?ModId=6&Lang=1&Regid=3'
];
const TRAVEL = /\b(flight|airport|airline|train|railway|rail|highway|expressway|road|bus|fog|strike|bandh|closure|closed|cancel\w*|divert\w*|delay\w*|flood|cyclone|snow|landslide|accident)\b/i;
const OFFICIAL = /(^|\.)(gov\.in|nic\.in|goindigo\.in|airindia\.com|indianrail\.gov\.in)$/;

export const outletOf = url => new URL(url).hostname.replace(/^www\./, '');
export const isOfficial = outlet => OFFICIAL.test(outlet);
const clean = s => String(s ?? '').replace(/<!\[CDATA\[|\]\]>/g, '').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, '\'').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
const day = s => { const t = Date.parse(s); return Number.isNaN(t) ? null : new Date(t + 330 * 60000).toISOString().slice(0, 10); };
const article = (headline, url, published, snippet = '') => { try { return headline && url && published ? { headline, url, outlet: outletOf(url), published, snippet: snippet.slice(0, 400) } : null; } catch { return null; } };
export const travelOnly = list => list.filter(a => TRAVEL.test(a.headline + ' ' + a.snippet));

export function fromGdelt(json) {
  const gdeltDay = s => /^\d{8}/.test(s || '') ? `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}` : null;
  return (json?.articles || []).map(a => article(clean(a.title), a.url, gdeltDay(a.seendate))).filter(Boolean);
}

export function fromRss(xml) {
  const tag = (block, name) => clean(block.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, 'i'))?.[1]);
  return [...String(xml).matchAll(/<item[\s>][\s\S]*?<\/item>/gi)].map(([b]) => article(tag(b, 'title'), tag(b, 'link'), day(tag(b, 'pubDate') || tag(b, 'dc:date')), tag(b, 'description'))).filter(Boolean);
}

export async function latest({ feeds = RSS, hours = 24 } = {}) {
  const gdelt = `${GDELT}?${new URLSearchParams({ query: GDELT_QUERY, mode: 'artlist', format: 'json', maxrecords: '75', sort: 'datedesc', timespan: hours + 'h' })}`;
  const get = async (url, read) => { try { const r = await io.fetch(url, { signal: AbortSignal.timeout(15000) }); if (!r.ok) throw Object.assign(new Error('feed'), { name: 'FeedHttp' + r.status }); return read(r); } catch (e) { console.error('news.feed.failed', e.name); return []; } };
  const lists = await Promise.all([get(gdelt, async r => fromGdelt(await r.json())), ...feeds.map(f => get(f, async r => fromRss(await r.text())))]);
  const seen = new Set();
  return travelOnly(lists.flat()).filter(a => !seen.has(a.url) && seen.add(a.url));
}
