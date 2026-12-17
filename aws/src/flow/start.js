// StartFn: an approved plan (an OUT# item in the table stream) becomes one Step Functions run.
// Everything here can be repeated: items are only created once, and the run's name allows one run per plan.
import { SFNClient, StartExecutionCommand } from '@aws-sdk/client-sfn';
import { mins } from '../../../src/wedding.js';
import { queue, rows, settle, look, isFinal, io } from './state.js';

const HOUR = 3600, DAY = 24 * HOUR;
let sfn; const client = () => io.starter || (sfn ||= new SFNClient({}));

// How long to wait for answers. A silent household must be rung while the first route can still be caught,
// so stop an hour before it leaves. The travel rules never offer a route leaving in under two hours.
export function waitFor(book, replanId, now, most = Number(process.env.WAIT_SECONDS) || 6 * HOUR) {
  // Every route counts, even one nobody is on yet: the family may move someone to it later.
  const first = Math.min(...(book.replans.get(replanId)?.options || []).map(o => mins(o.dep) * 60));
  return Math.floor(Math.min(most, Math.max(900, first - now / 1000 - HOUR)));
}

export async function begin({ weddingId, replanId, guestIds, ttl }) {
  const book = await look(weddingId); if (!book) return 'erased';
  const wait = waitFor(book, replanId, io.now());
  if (!await queue(weddingId, replanId, guestIds, { ttl: ttl || Math.floor(io.now() / 1000) + 120 * DAY, by: io.now() + wait * 1000 })) return 'erased';
  // Those with no seat at approval, and anyone who was quicker than us, need no voice note.
  if (await settle(weddingId, await rows(weddingId, replanId)) === null) return 'erased';
  const open = (await rows(weddingId, replanId)).filter(r => !isFinal(r)).map(r => r.guestId); if (!open.length) return 'settled';
  try {
    await client().send(new StartExecutionCommand({ stateMachineArn: process.env.STATE_MACHINE_ARN, name: `${weddingId}-${replanId}`, input: JSON.stringify({ weddingId, replanId, wait, guestIds: open }) }));
    return 'started';
  } catch (e) { if (e.name === 'ExecutionAlreadyExists') return 'already started'; throw e; }
}

export async function handler(event) {
  const batchItemFailures = [];
  for (const { eventName, dynamodb: d } of event.Records) {
    const item = d.NewImage; if (eventName === 'REMOVE' || !item?.sk?.S.startsWith('OUT#') || item.type?.S !== 'replan.approved') continue;
    const weddingId = item.weddingId.S, replanId = item.replanId.S;
    try {
      const result = await begin({ weddingId, replanId, guestIds: item.guestIds.L.map(x => x.S), ttl: Number(item.ttl?.N) });
      console.log(JSON.stringify({ outreach: result, weddingId, replanId }));
    } catch (e) {
      console.error(JSON.stringify({ outreach: 'not started', weddingId, replanId, error: e.name }));
      batchItemFailures.push({ itemIdentifier: d.SequenceNumber }); break; // Lambda resumes the stream from this record
    }
  }
  return { batchItemFailures };
}
