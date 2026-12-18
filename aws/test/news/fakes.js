export function model(answers) {
  const seen = [];
  return { seen, send: async c => { const text = c.input.messages[0].content[0].text, headline = text.match(/Headline: (.*)/)[1]; seen.push({ modelId: c.input.modelId, text }); const a = answers[headline]; if (!a) throw Object.assign(new Error('unscripted'), { name: 'Unscripted' }); return { output: { message: { content: [{ text: typeof a === 'string' ? a : 'Here you go: ' + JSON.stringify(a) }] } } }; } };
}
export function bus() {
  const sent = [];
  return { sent, fail: false, send: async function (c) { if (this.fail) return { FailedEntryCount: 1 }; for (const e of c.input.Entries) sent.push({ ...e, detail: JSON.parse(e.Detail) }); return { FailedEntryCount: 0 }; } };
}
export function web(pages) {
  const asked = [];
  return { asked, fetch: async url => { asked.push(url); const key = Object.keys(pages).find(k => url.startsWith(k)); const body = pages[key]; if (body === undefined) return { ok: false, status: 404 }; if (body instanceof Error) throw body; return { ok: true, status: 200, json: async () => body, text: async () => body }; } };
}

export const DEC_2025_ANSWERS = {
  'Chaos after India\'s biggest airline IndiGo cancels 1,200 flights': { type: 'other', places: ['New Delhi', 'Mumbai', 'Bengaluru', 'Hyderabad', 'Pune'], from: '2025-12-04', to: '2025-12-06', modes: ['flight'], airlines: ['6E'], summary: 'IndiGo grounds flights at five big airports as crew run short.', travel: true },
  'IndiGo cancels 550 flights across India, passengers face chaos as delays persist': { type: 'other', places: ['Delhi', 'Mumbai'], from: '2025-12-05', to: '2025-12-06', modes: ['flight'], airlines: ['6E'], summary: 'More IndiGo cancellations at Delhi and Mumbai.', travel: true },
  'IndiGo cancels over 400 flights as operational issues continue to cause widespread disruptions': { type: 'other', places: ['Delhi', 'Bengaluru', 'Hyderabad'], from: '2025-12-05', to: '2025-12-05', modes: ['flight'], airlines: ['6E'], summary: 'Hundreds of IndiGo departures lost in a day.', travel: true },
  'Civil Aviation Ministry Monitors IndiGo Flight Disruptions': { type: 'other', places: [], from: '2025-12-05', to: '2025-12-05', modes: ['flight'], airlines: ['6E'], summary: 'Ministry tracks IndiGo cancellations.', travel: true },
  'Winter fog disrupts Delhi Airport, over 60 flights cancelled and hundreds delayed': { type: 'weather', places: ['Delhi'], from: '2025-12-15', to: '2025-12-15', modes: ['flight'], summary: 'Fog cancels flights at Delhi.', travel: true },
  'Several Flights & Trains Experienced Disruptions Due to Dense Fog in Delhi & NCR Region': { type: 'weather', places: ['Delhi'], from: '2025-12-18', to: '2025-12-18', modes: ['flight', 'train'], summary: 'Fog holds up flights and trains in Delhi.', travel: true },
  'Dense fog engulfs several parts of northern India, disrupts flight and train operations; 64 flights cancelled': { type: 'weather', places: ['North India', 'Delhi'], from: '2025-12-29', to: '2025-12-29', modes: ['flight', 'train'], summary: 'North India fog cancels flights and delays trains.', travel: true },
  'Fog disruptions: 118 flights cancelled, many redirected at Delhi airport': { type: 'weather', places: ['Delhi Airport'], from: '2025-12-29', to: '2025-12-30', modes: ['flight'], summary: 'Second fog day at Delhi airport.', travel: true }
};
