export const STATUSES = ['on-time', 'delayed', 'cancelled', 'unknown'];
export const PUBLIC_PAGES = {
  train: number => /^[0-9]{5}$/.test(number) ? `https://www.confirmtkt.com/train-running-status/${number}` : null,
  flight: number => /^[A-Z0-9]{2}[0-9]{1,4}$/.test(number) ? `https://www.flightaware.com/live/flight/${number}` : null,
};
export const INSTRUCTION = 'Read only what this public page shows. Do not click sign-in, login or account links. Report whether the service is on time, delayed or cancelled, and the delay in minutes if the page gives one.';
export const SCHEMA = { type: 'object', properties: { status: { type: 'string', enum: STATUSES }, delayMinutes: { type: ['integer', 'null'] } }, required: ['status'] };
const SIMULATED = { 'on-time': { status: 'on-time', delayMinutes: 0 }, delayed: { status: 'delayed', delayMinutes: 45 } };

export const sourceUrl = (mode, number) => PUBLIC_PAGES[mode]?.(String(number ?? '').toUpperCase()) ?? null;

export function workerAct({ url, fetchFn = fetch }) {
  return async request => {
    const r = await fetchFn(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(request) });
    if (!r.ok) throw new Error(`Status worker answered ${r.status}`);
    return r.json();
  };
}

export function simulatedAct(kind = 'delayed') {
  return async () => SIMULATED[kind];
}

export async function readStatus({ mode, number }, { act, now = Date.now(), simulated = false }) {
  const source = sourceUrl(mode, number);
  if (!source) return null;
  const found = await act({ url: source, instruction: INSTRUCTION, schema: SCHEMA });
  const status = STATUSES.includes(found?.status) ? found.status : 'unknown';
  const delay = Number.isInteger(found?.delayMinutes) && found.delayMinutes >= 0 ? found.delayMinutes : null;
  return { status, delay, source, checkedAt: new Date(now).toISOString(), ...(simulated && { simulated: true }) };
}

export const STATUS_QUESTION = /\b(late|delay(ed)?|on time|running|cancel(l?ed)?|status|eta|reach(ing)? when)\b|(देर|लेट|कैंसिल)/i;
export const asksAboutStatus = question => STATUS_QUESTION.test(question);

export function statusLine(found, mode, number) {
  const label = `The caller’s ${mode} ${number}`;
  const how = found.simulated ? ' (simulated example, not a live reading)' : '';
  const when = `, read from a public page at ${found.checkedAt}`;
  if (found.status === 'unknown') return `${label} has no readable status on its public page${when}.`;
  if (found.status === 'delayed') return `${label} is delayed${found.delay ? ` by about ${found.delay} minutes` : ''}${when}${how}.`;
  return `${label} is ${found.status === 'on-time' ? 'on time' : 'cancelled'}${when}${how}.`;
}

export const liveStatus = {
  act: () => process.env.STATUS_WORKER_URL ? workerAct({ url: process.env.STATUS_WORKER_URL }) : process.env.STATUS_SIMULATE ? simulatedAct(process.env.STATUS_SIMULATE) : null,
  simulated: () => !process.env.STATUS_WORKER_URL && !!process.env.STATUS_SIMULATE,
};

export async function tripStatusLine(trip, now = Date.now(), source = liveStatus) {
  const act = source.act();
  if (!act || !trip || !sourceUrl(trip.mode, trip.number)) return null;
  try {
    const found = await readStatus(trip, { act, now, simulated: source.simulated() });
    return found && statusLine(found, trip.mode, trip.number);
  } catch {
    return null;
  }
}
