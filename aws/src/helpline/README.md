# Guest helpline (R07)

Guests ask a question on their invitation page, and the helpline answers from the event's own data. The answer is checked by Bedrock Guardrails. When it is unsure, the helpline tells the guest the family will get back to them and puts the question in front of the hosts. Lane: voice.

## How an answer is made

`answer({ eventId, guestId, channel, question, lang })` in `answer.js` returns `{ text, grounded, handover, emergency? }`. `channel` is `web`, `call`, `whatsapp` or `host`. The steps, in order:

1. **Emergency words** (English, Hinglish, Hindi): the guest is told to ring 112 and the hosts are alerted at the same moment (`helpline.emergency`). No model call stands in between.
2. **Another guest's name** in the question: handed over before any model or search sees it. Whole name parts only. The caller's own name and the hosts' name don't count.
3. **Facts**, gathered for this event only:
   - computed live from the guest book: the venue and schedule (sessions, or the start time), how many of the expected guests have reached, the gates, lots and landmarks the hosts marked (`PLACE#`, R08), and the caller's own table and room (`ARRIVE#<guestId>`, R10) when set;
   - the hosts' own facts, from a Bedrock Knowledge Base, with a metadata filter `eventId = <this event>` on every retrieval.
4. **Amazon Nova 2 Lite** (`global.amazon.nova-2-lite-v1:0`, Converse, temperature 0) writes at most two sentences from the facts, in the guest's language. If the facts don't answer it, the model replies `HANDOVER`.
5. **Guardrails** (`ApplyGuardrail`, source `OUTPUT`) checks the answer against the facts with contextual grounding (grounding 0.75, relevance 0.5) and blocks phone numbers and emails. If it intervenes, the answer is dropped and the question is handed over.

A handover stores the question for the hosts and tells them it exists. Nothing the helpline fails at reaches the guest as a guess: a Bedrock error is a 500, and the page says to ring the family.

A host trying a question from the host page (`channel: 'host'`) gets the same answer but alerts nobody and stores nothing.

## Routes

Served by `HelplineFn` (`handler.js`), not `ApiFn`. API Gateway sends these exact paths to it. `npm run dev` does the same locally. 12 requests a minute per caller.

| Route | Who | Body | Returns |
| --- | --- | --- | --- |
| `GET /api/g/:id/helpline?lang=en\|hi` | guest token | | `{ greeting }`: says it is an AI answering for the hosts |
| `POST /api/g/:id/helpline` | guest token | `{ question, lang? }` | `answer()`. 409 for a guest who said no |
| `GET /api/e/:id/helpline` | host key | | `{ facts, asks, topics }` |
| `POST /api/e/:id/helpline` | host key | `{ type: 'fact.put', data: { id?, topic, en, hi? } }` | `{ facts, asks, topics }` |
| | | `{ type: 'fact.remove', data: { id } }` | same |
| | | `{ type: 'ask.clear', data: { id } }` | same: the host answered it |
| | | `{ type: 'ask', data: { question, lang? } }` | `answer()` with `channel: 'host'` |

`topics`: `schedule`, `venue`, `parking`, `food`, `rooms`, `travel`, `other`. Up to 80 facts per event, each up to 500 letters, English required, Hindi optional.

## Items

| pk | sk | Holds |
| --- | --- | --- |
| `E#<eventId>` | `KB#<factId>` | `{ fact: { id, topic, en, hi? }, ttl }` |
| `E#<eventId>` | `ASK#<ms>-<rand>` | `{ ask: { id, guestId, channel, reason, question, at, emergency? }, ttl }`, newest first, question cut to 300 letters |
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

Transaction Search is one setting for the whole account, not a resource the stack owns. The stack turns it on with one X-Ray call (`UpdateTraceSegmentDestination`) through a custom resource, and removing the stack leaves it on. It keeps AWS's default indexing rule, which already indexes 1% of spans; the Lambda runtime's SDK has no `UpdateIndexingRules` command to change it. AWS's own `AWS::XRay::TransactionSearchConfig` can't be removed while the setting is still switching on, which left the first deploy stuck in `ROLLBACK_FAILED`.

The layer ARN is built by `otelLayer` in `aws/infra/lib/region.js` from the stack's region and `OTEL_LAYER_VERSION`. Version 16 exists in `ap-southeast-2` (checked 19 Dec 2026, published 18 Sep 2026). Check the ADOT docs' Node.js table before deploying.

## Logs

One JSON line per answer: `{ event: 'helpline', channel, grounded, handover, reason?, grounding?, relevance?, passages? }`. Never the question, the answer, a name or a token.

## WhatsApp (R16)

`whatsapp.js`. The same `answer()` as the guest page, with `channel: 'whatsapp'`.

- **Linking a number to a guest.** The guest page's helpline box shows "Ask on WhatsApp" when the stack has a WhatsApp number. It opens `wa.me/<number>` with "Namaste! My invitation code is `<code>`" (or the Hindi line) already typed. The code is 8 letters, one per guest (`guestCode`). The first message with a valid code links that sender to the guest. Later messages from the same number use the link, and a new code moves the link.
- **Replies.**
  - The first reply after linking is the AI greeting, so every conversation opens by saying it's an AI answering for the hosts.
  - After that, each text message is answered, and a handover adds the family's number.
  - A sender with no link gets a bilingual message pointing to the invitation, never an answer.
  - So do pictures and voice notes: they get a bilingual "text only" message.
  - A guest who said no is told the helpline is for guests who are coming.
- **Privacy.** The sender's number is kept only as a SHA-256 hash (`WA#<hash>`), never stored, logged or put in an event. Logs hold `{ event: 'whatsapp', outcome }` only.
- **Delivery.** End User Messaging Social publishes every WhatsApp event to an SNS topic, which invokes `HelplineFn`. Its handler hands SNS records to `whatsapp.js`. Each WhatsApp message id is handled once (`WAMSG#`, kept 2 days). If the reply fails to send, the mark is cleared and the error rethrown, so Lambda's retry sends it. 6 messages a minute per sender.
- **Sending.** `SendWhatsAppMessage` with Meta's text message JSON, API `v20.0`, from the stack's one phone number. Replies go out within WhatsApp's 24-hour window, because the guest wrote first, so no message templates are needed.

| pk | sk | Holds |
| --- | --- | --- |
| `E#<eventId>` | `WACODE#<guestId>` | `{ code }`, the guest's code |
| `WACODE#<code>` | `CODE` | `{ eventId, guestId }` |
| `WA#<sha256 of number>` | `LINK` | `{ eventId, guestId }` |
| `WAMSG#<hash of message id>` | `SEEN` | handled once, 2 days |

`GET /api/g/:id/helpline` also returns `whatsapp: { number, code, text } | null`.

## Status reader and phone line (R17)

### Status reader

`status-reader.js`. When a guest asks "is my train late?" (`asksAboutStatus`) and has a train or flight number, `answer()` reads that service's PUBLIC status page and adds one fact line to the facts. The model and Guardrails then phrase and check it like any other fact. Never an account sign-in; the instruction sent to the browser agent says so.

- `readStatus({ mode, number }, { act })` returns `{ status: 'on-time'|'delayed'|'cancelled'|'unknown', delay (minutes or null), source (url), checkedAt, simulated? }`.
- Pages: trains `confirmtkt.com/train-running-status/<5 digits>`, flights `flightaware.com/live/flight/<IATA code and number>`. Only these two public pages are ever opened. Check them before the demo.
- `act` is injected. Tests use a fake. If no reader is configured, or it fails, the helpline just answers without a status line.
- Simulated readings (`STATUS_SIMULATE=delayed|on-time`) carry `simulated: true` and the fact line says "simulated example, not a live reading".

Nova Act availability (checked 18 Dec 2026): the SDK is Python only (`pip install nova-act`, Python 3.10+, API key or IAM auth, us-east-1). There is no Node SDK. So the real invocation path is a small Python worker, outside this repo's Lambdas: it takes `{ url, instruction, schema }`, runs `NovaAct(starting_page=url).act_get(instruction, schema=schema)`, and returns `{ status, delayMinutes }`. Set `STATUS_WORKER_URL` on `HelplineFn` to its HTTPS address and `workerAct` posts to it. The worker is not built yet.

### Phone line (Amazon Connect)

`aws/infra/lib/connect.js`, behind `-c connect=true` (default off: a Connect instance and number bill while they exist). Options: `-c connectCountry=US` (default US) and `-c connectEvent=<eventId>`.

- Creates one Connect instance (inbound calls only, alias `<stack>-helpline-<account>`, since a Connect-managed instance needs one and the alias must be unique), a contact flow that says it is an AI helpline, calls `HelplineFn`, and speaks the reply, the Lambda association, and one DID phone number in the chosen country.
- `HelplineFn` is the same agent: `connect-call.js` takes the flow's `{ eventId, question, guestId }` and calls `answer()` with `channel: 'call'`. Returns `{ text, handover, emergency }` as strings.
- Least privilege: Connect gets only a resource-based `lambda:InvokeFunction` on `HelplineFn`, for that instance's ARN and this account. No IAM role is added.
- India is refused in CDK. Indian numbers are hard on Connect and need AWS Support.
- Not built yet: turning the caller's speech into `question` (an Amazon Lex bot in the flow) and identifying the guest. The flow reads `question` and `guestId` from contact attributes.

## Not here yet

- Voice calls (R01's call server) will call `answer()` with `channel: 'call'`. The call integration waits for R01, which is changing `aws/voice/`.
- Landmark directions beyond "go to Gate 2" use R08's places once it merges. Until then, `PLACE#` items are read if present.
