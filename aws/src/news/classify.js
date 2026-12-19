import { ConverseCommand } from '@aws-sdk/client-bedrock-runtime';
import { io } from './io.js';

export const MODEL = process.env.NEWS_MODEL_ID || 'global.amazon.nova-2-lite-v1:0';
export const TYPES = ['strike', 'closure', 'weather', 'accident', 'other'];
const MODES = ['flight', 'train', 'road'], MAX_PLACES = 6, MAX_SUMMARY = 140, MAX_DAYS = 14;
const DATE = /^\d{4}-\d\d-\d\d$/;

const SYSTEM = `You sort Indian travel news for a guest travel assistant. Read one headline and reply with JSON only, no other text:
{"type": one of ${JSON.stringify(TYPES)}, "places": [cities, airports or states the disruption is in, plain English names], "from": "YYYY-MM-DD", "to": "YYYY-MM-DD", "modes": subset of ${JSON.stringify(MODES)}, "airlines": [two-character IATA codes of airlines named], "trains": [train numbers named], "summary": "one line in your own words, under ${MAX_SUMMARY} characters, never the headline itself", "travel": true if it disrupts journeys}
Resolve today, tomorrow and weekdays against the published date. If no dates are given, use the published date for both. Fog, rain, snow, cyclones and floods are weather. Mass flight cancellations from crew rules are other.`;

const shiftDay = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 86400e3).toISOString().slice(0, 10);
const words = (v, max, len) => (Array.isArray(v) ? v : []).filter(s => typeof s === 'string').map(s => s.replace(/\s+/g, ' ').trim()).filter(s => s && s.length <= len).slice(0, max);

export function sorted(raw, a) {
  const from = DATE.test(raw?.from) ? raw.from : a.published, to0 = DATE.test(raw?.to) && raw.to >= from ? raw.to : from;
  const to = to0 > shiftDay(from, MAX_DAYS) ? shiftDay(from, MAX_DAYS) : to0;
  let summary = typeof raw?.summary === 'string' ? raw.summary.replace(/\s+/g, ' ').trim().slice(0, MAX_SUMMARY) : '';
  const type = TYPES.includes(raw?.type) ? raw.type : 'other', places = words(raw?.places, MAX_PLACES, 60);
  if (!summary || summary.toLowerCase() === a.headline.toLowerCase()) summary = `${type[0].toUpperCase() + type.slice(1)} reported${places.length ? ' in ' + places.join(', ') : ''}, ${from}${to !== from ? ' to ' + to : ''}.`;
  return { type, places, from, to, summary, travel: raw?.travel !== false,
    modes: words(raw?.modes, 3, 6).filter(m => MODES.includes(m)), airlines: words(raw?.airlines, 6, 2).map(s => s.toUpperCase()).filter(s => /^[A-Z0-9]{2}$/.test(s)), trains: words(raw?.trains, 6, 5).filter(s => /^\d{5}$/.test(s)) };
}

export function parse(text) { const m = String(text).match(/\{[\s\S]*\}/); try { return m ? JSON.parse(m[0]) : null; } catch { return null; } }

export async function classify(a) {
  const prompt = `Published: ${a.published}\nOutlet: ${a.outlet}\nHeadline: ${a.headline}${a.snippet ? '\nFirst lines: ' + a.snippet : ''}`;
  const r = await io.bedrock.send(new ConverseCommand({ modelId: MODEL, system: [{ text: SYSTEM }], messages: [{ role: 'user', content: [{ text: prompt }] }], inferenceConfig: { maxTokens: 400, temperature: 0 } }));
  return sorted(parse(r.output?.message?.content?.map(c => c.text || '').join('')), a);
}
