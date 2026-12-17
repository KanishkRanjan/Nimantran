// WatchFn: closes households. It is called by
//   the table stream, when guests change   -> settle whoever answered, was removed or was replanned
//   the dead-letter queue                  -> 'failed' for a voice note that could not be made
//   Step Functions { action: 'failed' }    -> the same, when a household could not even be queued
//   Step Functions { action: 'sweep' }     -> the last step of every run: nobody is left waiting
import { SQSClient, SendMessageCommand } from '@aws-sdk/client-sqs';
import { unmarshall } from '@aws-sdk/util-dynamodb';
import { createHash } from 'node:crypto';
import { rows, row, settle, look, lastWord, overdue, release, isFinal, answer, each, io } from './state.js';

let sqs; const queue = () => io.sqs || (sqs ||= new SQSClient({}));
// A household whose note is ready can still answer, so only the timeout closes that one.
const noVoice = r => r.state === 'ready' ? null : lastWord(r);

async function watch(weddingId, records) {
  const list = await rows(weddingId); if (!list.length) return;
  // Newest answer wins within the batch. The book itself is asked first, in settle().
  const said = new Map();
  for (const { dynamodb: d } of records) for (const g of Object.values(d.NewImage?.data?.M ? unmarshall(d.NewImage.data.M) : {})) if (['confirmed', 'help'].includes(g.plan?.state)) said.set(`O#${g.plan.replan}#${g.id}`, answer(g, g.plan.replan));
  await settle(weddingId, list, { said, giveUp: r => overdue(r) ? lastWord(r) : null });

  // The family chose a route, or another one, after we were done with this household: make a note for it.
  const noted = list.filter(r => r.note || ['ready', 'help'].includes(r.state)), book = noted.length && await look(weddingId); if (!book) return;
  await each(noted, async r => {
    const p = book.guests.get(r.guestId)?.plan; if (p?.replan !== r.replanId || !p.option || p.option === r.note || p.state === 'confirmed') return;
    const id = createHash('sha256').update([weddingId, r.replanId, r.guestId, r.updatedAt, p.option, book.v].join()).digest('hex');
    await queue().send(new SendMessageCommand({ QueueUrl: process.env.QUEUE_URL, MessageGroupId: `${weddingId}-${r.guestId}`, MessageDeduplicationId: id, MessageBody: JSON.stringify({ weddingId, replanId: r.replanId, guestId: r.guestId, refresh: true }) }));
  });
}

async function giveUp({ weddingId, replanId, guestId, token, refresh }) {
  if (refresh) return; // without a note for the right route, the API plays none
  const r = await row(weddingId, replanId, guestId), left = r && await settle(weddingId, [r], { giveUp: noVoice });
  if (token && !left?.length) await release([token]);
}

async function sweep({ weddingId, replanId }) {
  const left = await settle(weddingId, await rows(weddingId, replanId), { giveUp: lastWord }); if (left === null) return { erased: true };
  const list = await rows(weddingId, replanId), open = list.filter(r => !isFinal(r)).length;
  if (open && await look(weddingId)) throw new Error(`${open} households still waiting`); // the state machine tries again
  return list.reduce((n, r) => ({ ...n, [r.state]: (n[r.state] || 0) + 1 }), {});
}

export async function handler(event) {
  if (event.action === 'sweep') return sweep(event);
  if (event.action === 'failed') { await giveUp(event); return {}; }
  const batchItemFailures = [], books = new Map();
  for (const r of event.Records) {
    if (r.eventSource === 'aws:sqs') { try { await giveUp(JSON.parse(r.body)); } catch (e) { console.error(JSON.stringify({ deadLetter: 'failed', error: e.name })); batchItemFailures.push({ itemIdentifier: r.messageId }); } continue; }
    const { pk, sk } = r.dynamodb.Keys; if (sk.S.startsWith('G#')) books.set(pk.S.slice(2), [...(books.get(pk.S.slice(2)) || []), r]);
  }
  // Streams resume from the earliest failure, so report just that one.
  const stuck = [];
  for (const [id, records] of books) try { await watch(id, records); } catch (e) { console.error(JSON.stringify({ watch: 'failed', weddingId: id, error: e.name })); stuck.push(event.Records.indexOf(records[0])); }
  if (stuck.length) batchItemFailures.push({ itemIdentifier: event.Records[Math.min(...stuck)].dynamodb.SequenceNumber });
  return { batchItemFailures };
}
