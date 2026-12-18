# Guest helpline (R07)

Guests ask a question on their invitation page, and the helpline answers from the event's own data. The answer is checked by Bedrock Guardrails. When it is unsure, the helpline tells the guest the family will get back to them and puts the question in front of the hosts. Lane: voice.

## How an answer is made

`answer({ eventId, guestId, channel, question, lang })` in `answer.js` returns `{ text, grounded, handover, emergency? }`. `channel` is `web`, `call`, `whatsapp` or `host`. The steps, in order:

1. **Emergency words** (English, Hinglish, Hindi): the guest is told to ring 112 and the hosts are alerted at the same moment (`helpline.emergency`). No model call stands in between.
2. **Another guest's name** in the question: handed over before any model or search sees it. Whole name parts only. The caller's own name and the hosts' name don't count.
3. **Facts**, gathered for this event only:
   - computed live from the guest book: the venue and schedule (sessions, or the start time), how many of the expected guests have reached, the gates, lots and landmarks the hosts marked (`PLACE#`, R08), and the caller's own table and room (`ARRIVE#<guestId>`, R10) when set;
   - the hosts' own facts, from a Bedrock Knowledge Base, with a metadata filter `eventId = <this event>` on every retrieval.
4. **Amazon Nova 2 Lite** (`us.amazon.nova-2-lite-v1:0`, Converse, temperature 0) writes at most two sentences from the facts, in the guest's language. If the facts don't answer it, the model replies `HANDOVER`.
5. **Guardrails** (`ApplyGuardrail`, source `OUTPUT`) checks the answer against the facts with contextual grounding (grounding 0.75, relevance 0.5) and blocks phone numbers and emails. If it intervenes, the answer is dropped and the question is handed over.

A handover stores the question for the hosts and tells them it exists. Nothing the helpline fails at reaches the guest as a guess: a Bedrock error is a 500, and the page says to ring the family.

A host trying a question from the host page (`channel: 'host'`) gets the same answer but alerts nobody and stores nothing.

## Routes

Served by `HelplineFn` (`handler.js`), not `ApiFn`. API Gateway sends these exact paths to it. `npm run dev` does the same locally. 12 requests a minute per caller.

| Route | Who | Body | Returns |
| --- | --- | --- | --- |
| `GET /api/g/:id/helpline?lang=en\|hi` | guest token | | `{ greeting }`: says it is an AI answering for the hosts |
| `POST /api/g/:id/helpline` | guest token | `{ question, lang? }` | `answer()`. 409 for a guest who said no |
| `GET /api/w/:id/helpline` | host key | | `{ facts, asks, topics }` |
| `POST /api/w/:id/helpline` | host key | `{ type: 'fact.put', data: { id?, topic, en, hi? } }` | `{ facts, asks, topics }` |
| | | `{ type: 'fact.remove', data: { id } }` | same |
| | | `{ type: 'ask.clear', data: { id } }` | same: the host answered it |
| | | `{ type: 'ask', data: { question, lang? } }` | `answer()` with `channel: 'host'` |

`topics`: `schedule`, `venue`, `parking`, `food`, `rooms`, `travel`, `other`. Up to 80 facts per event, each up to 500 letters, English required, Hindi optional.

## Items

| pk | sk | Holds |
| --- | --- | --- |
| `W#<eventId>` | `KB#<factId>` | `{ fact: { id, topic, en, hi? }, ttl }` |
| `W#<eventId>` | `ASK#<ms>-<rand>` | `{ ask: { id, guestId, channel, reason, question, at, emergency? }, ttl }`, newest first, question cut to 300 letters |
| `HELPLINE` | `SYNC` | `{ pending: true }` while a Knowledge Base sync is owed |

`pk` becomes `E#` with the rest of the table in R18. `reason` is `not-in-facts`, `guardrail`, `other-guest` or `emergency`.

## Knowledge Base

- Each fact is also written to the facts bucket as `facts/<eventId>/<factId>.txt` with `facts/<eventId>/<factId>.txt.metadata.json` = `{ "metadataAttributes": { "eventId": "...", "topic": "..." } }`. The data source reads `facts/` with no chunking: one fact, one vector.
- Embeddings: Titan Text Embeddings V2, 1024 dimensions. Vector store: an S3 Vectors index (`float32`, cosine), cheaper than OpenSearch Serverless for a store this small and with nothing running while idle.
- After every edit, `StartIngestionJob`. If a sync is already running (`ConflictException`), the `HELPLINE/SYNC` item records that one is owed, and the next question or edit starts it.
- Event isolation is the retrieval filter, not separate stores: every `Retrieve` carries `filter: { equals: { key: 'eventId', value } }`, and a test checks it.
- Template facts (R18 `render(event, lang).facts`) are not seeded yet: R18 isn't merged. They will be written the same way, with `topic` from the template.

## Events

On the default bus, source `nimantran.helpline`. Like every lane event, the detail carries ids only, never the guest's words. The hosts read the question from the `ASK#` item.

| detail-type | detail |
| --- | --- |
| `helpline.handover` | `{ eventId, guestId, channel, reason, askId }` |
| `helpline.emergency` | `{ eventId, guestId, channel, askId }` |

The live channel (R11) forwards both to the hosts' open pages. The host page toasts them, and the Helpline dialog lists open questions with an "Answered" button.

## Tracing

`HelplineFn` runs the AWS Distro for OpenTelemetry layer (Application Signals, `AWSOpenTelemetryDistroJs`) with `AWS_LAMBDA_EXEC_WRAPPER=/opt/otel-instrument` and X-Ray active tracing. The stack turns on CloudWatch Transaction Search (1% of spans indexed, all spans kept in `aws/spans`) and Application Signals. One question shows as one trace: Knowledge Base retrieval, the Nova call and the Guardrails check, each with its time. That trace and a Guardrails handover are the video's proof moments.

The layer ARN is a constant, `OTEL_LAYER` in `aws/infra/lib/helpline.js`, taken from the ADOT docs' Node.js table for `us-east-1` (version 16 on 18 Dec 2026). Check it there before deploying.

## Logs

One JSON line per answer: `{ event: 'helpline', channel, grounded, handover, reason?, grounding?, relevance?, passages? }`. Never the question, the answer, a name or a token.

## Not here yet

- Voice calls (R01's call server) and WhatsApp (R16) will call `answer()` with `channel: 'call'` or `'whatsapp'`. The call integration waits for R01, which is changing `aws/voice/`.
- Landmark directions beyond "go to Gate 2" use R08's places once it merges. Until then, `PLACE#` items are read if present.
