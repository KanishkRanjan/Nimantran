// OutreachFn: takes households off the queue and gives each one a voice note. Nobody is contacted from here:
// the family still presses send. Any message can arrive twice, late, or after a crash, so each step can be repeated.
import { PollyClient, SynthesizeSpeechCommand } from '@aws-sdk/client-polly';
import { S3Client, PutObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { SQSClient, ChangeMessageVisibilityCommand } from '@aws-sdk/client-sqs';
import { audioKey, claim, row, made, unmade, settle, release, look, answer, isFinal, crashing, each, io } from './state.js';
import { voiceNote } from './words.js';

const real = {}, client = (name, C) => io[name] || (real[name] ||= new C({}));
// Retry soon, then more slowly. A 60-second crash uses up at most 5 of the 10 tries.
const WAITS = [5, 10, 20, 30, 60];

// Same words, same recording. Kept only in memory, and never as a failed promise.
const recent = new Map();
export const forget = () => recent.clear();
function speak({ lang, ssml }) {
  if (!recent.has(ssml)) {
    if (recent.size >= 50) recent.delete(recent.keys().next().value);
    const made = client('polly', PollyClient).send(new SynthesizeSpeechCommand({ Engine: 'neural', VoiceId: 'Kajal', LanguageCode: lang === 'hi' ? 'hi-IN' : 'en-IN', TextType: 'ssml', Text: ssml, OutputFormat: 'mp3' })).then(r => r.AudioStream.transformToByteArray());
    made.catch(() => recent.delete(ssml)); recent.set(ssml, made);
  }
  return recent.get(ssml);
}
const Bucket = () => process.env.AUDIO_BUCKET;
const erase = j => client('s3', S3Client).send(new DeleteObjectCommand({ Bucket: Bucket(), Key: audioKey(j.weddingId, j.replanId, j.guestId) }));

// The demo crash, half of the time before the voice note is made and half of the time after it is stored but
// before that is written down. The second kind is the harder one to recover from.
const boom = (j, when) => { if (j.crash && (j.row.tries + j.guestId.charCodeAt(j.guestId.length - 1)) % 2 === (when === 'before' ? 0 : 1)) throw Object.assign(new Error('Crash switch'), { name: 'DemoCrash' }); };

async function work(weddingId, jobs, fail) {
  const safely = fn => async j => { try { await fn(j); } catch (e) { fail(j, e); } }, live = () => jobs.filter(j => !j.done);
  const crash = new Map(await Promise.all([...new Set(jobs.map(j => j.replanId))].map(async r => [r, await crashing(weddingId, r)])));

  // 1. Say we have it and store the task token. 2. Only then read the book. See claim().
  await each(jobs, safely(async j => {
    j.crash = crash.get(j.replanId);
    j.row = j.refresh ? await row(weddingId, j.replanId, j.guestId) : await claim(weddingId, j.replanId, j.guestId, j.token);
    if (!j.row) { await erase(j); await release([j.token].filter(Boolean)); j.done = true; } // the book was erased
    else if (isFinal(j.row) && !j.refresh) { await release([j.token].filter(Boolean)); j.done = true; }
  }));
  // After each recording, read the book again: the family may have moved this household to another route meanwhile.
  for (let pass = 0; pass < 4 && live().length; pass++) {
    const book = await look(weddingId);
    await each(live(), safely(async j => {
      if (!book) { await erase(j); await release([j.token].filter(Boolean)); j.done = true; return; }
      const g = book.guests.get(j.guestId);
      if (answer(g, j.replanId)) { if (!await settle(weddingId, [j.row])) await release([j.token].filter(Boolean)); j.done = true; return; }
      const replan = book.replans.get(j.replanId), option = replan.options.find(o => o.id === g.plan.option);
      if (j.row.note === option.id) { j.done = true; return; }
      boom(j, 'before');
      const Body = await speak(voiceNote(book.meta, replan, option));
      j.row = await unmade(j.row);
      // The API plays a note only if this option is still the household's route.
      await client('s3', S3Client).send(new PutObjectCommand({ Bucket: Bucket(), Key: audioKey(weddingId, j.replanId, j.guestId), Body, ContentType: 'audio/mpeg', Metadata: { option: option.id } }));
      boom(j, 'after');
      const next = await made(j.row, option.id); if (next) j.row = next; else { await erase(j); await release([j.token].filter(Boolean)); j.done = true; }
    }), 5);
  }
  for (const j of live()) fail(j, new Error('The plan kept changing'));
}

export async function handler(event) {
  const failed = new Set(), books = new Map();
  for (const r of event.Records) { const j = { ...JSON.parse(r.body), r }; books.set(j.weddingId, [...(books.get(j.weddingId) || []), j]); }
  const fail = (j, e) => { j.done = true; failed.add(j.r); console.error(JSON.stringify({ voice: 'failed', weddingId: j.weddingId, replanId: j.replanId, guestId: j.guestId, try: Number(j.r.attributes?.ApproximateReceiveCount), error: e.name })); };
  await Promise.all([...books].map(async ([id, jobs]) => { try { await work(id, jobs, fail); } catch (e) { for (const j of jobs) if (!j.done) fail(j, e); } }));
  // Bring failed messages back sooner than the queue would. If this fails too, the queue's own timeout does it.
  await Promise.all([...failed].map(r => client('sqs', SQSClient).send(new ChangeMessageVisibilityCommand({ QueueUrl: process.env.QUEUE_URL, ReceiptHandle: r.receiptHandle, VisibilityTimeout: WAITS[r.attributes?.ApproximateReceiveCount - 1] ?? 60 })).catch(() => {})));
  return { batchItemFailures: [...failed].map(r => ({ itemIdentifier: r.messageId })) };
}
