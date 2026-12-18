import { live, replayFor } from './watch.js';

const DATE = /^\d{4}-\d\d-\d\d$/;
export async function handler(input = {}) {
  const replay = typeof input.replay === 'string';
  if (replay && (typeof input.eventId !== 'string' || (input.to && !DATE.test(input.to)) || (input.day !== undefined && !(Number.isInteger(input.day) && input.day > 0)))) throw Object.assign(new Error('Replay needs eventId, and day and to in the right form'), { name: 'BadReplay' });
  const counts = replay ? await replayFor(input.eventId, input) : await live();
  console.log('news.run', JSON.stringify({ replay: replay ? input.replay : null, ...counts }));
  return counts;
}
