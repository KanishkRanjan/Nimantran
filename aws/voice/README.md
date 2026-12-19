# Voice

A guest taps Talk on the invitation page. A guest who hasn't replied yet gives their reply by voice: coming or not, how many, how they travel, the train or flight number and times. A guest with a new travel plan hears it and can say yes or ask for help. Both calls work in Hindi or English. This container joins the browser's WebSocket to Amazon Nova 2.5 Sonic on Amazon Bedrock.

## Files

- `ticket.js`: 60-second, single-use call tickets. The API imports it. A ticket names its purpose, `plan` or `rsvp`; the API picks `plan` when the guest has a new plan and `rsvp` otherwise. The purpose is signed, so it can't be changed.
- `server.js`: who may connect, and how much they may send. `call.js`: one call. `tools.js`: what the model may do on a plan call. `rsvp.js`: what it may do on an RSVP call. The call takes its toolset and prompt from the ticket's purpose. `words.js`: the prompt and every travel sentence.
- `bedrock.js`: the only file that talks to Bedrock. `index.js`: settings and start-up.

## Rules the server enforces, whatever the model says

- The household comes from the ticket. Tools take no guest or event id, and ids the model adds are ignored.
- Every call opens with the server's own words: an AI calling on behalf of the hosts, in Hindi and English, before the plan or invitation.
- `confirm_plan` needs the option id `get_plan` returned in this call, on the same replan. It works only after at least 4 seconds of speech reached the browser without interruption and the guest then spoke.
- The guest's latest answer must also contain a clear yes, in Hindi or English, with no "no", doubt or question in it (`agreed` in `words.js`). Anything else is asked again.
- RSVP calls: `get_invitation`, then `check_reply`, then `save_reply`. `check_reply` refuses a headcount outside 1 to 30, a train number that `trainNumber()` in `web/fog.js` doesn't accept, a flight number that isn't a two-character airline code and 1 to 4 digits (`6E2134`, `NV214`), missing times, or an arrival before the departure. When it accepts, it returns a read-back written here, and holds the reply. `save_reply` takes no input: it saves exactly the reply that was read back, through `change()` and the guest book's `rsvp` action, and only after the read-back was heard in full and the guest's answer passes `agreed`. A "no" or anything unclear saves nothing. It also refuses if the reply changed on the page during the call. A guest who doesn't know their travel yet keeps the trip they had.
- The server can't judge whether the speech was really the plan, or fix a misheard answer. The page still shows the plan and its buttons.
- Guest names reach the model only as data in a tool result, with brackets and quotes removed.
- Logs hold the event, reason, error name and length of a call. Never ids, names, words or tickets.

## Settings

| Name | |
| --- | --- |
| `ORIGINS` | Required. Allowed sites, comma separated, such as `https://example.com` |
| `VOICE_SECRET_ARN` or `VOICE_SECRET` | Required. The same plain string the API signs with, 32 characters or more |
| `TABLE` | DynamoDB table |
| `VOICE_MODEL_ID` | Default `amazon.nova-2-5-sonic` |
| `BEDROCK_REGION` | Default `ap-northeast-1` (Tokyo). The stack sets it from `aws/infra/lib/region.js` |
| `CALLS_PER_HOUR` | Default 20 per household. Refused calls don't count |
| `MAX_CALLS` | Default 10 per container. Bedrock's default is 20 at once per account and Region |
| `PORT` | Default 8080 |

IAM: `bedrock:InvokeModel` on `arn:aws:bedrock:<region>::foundation-model/amazon.nova-2-5-sonic`; `dynamodb:GetItem`, `Query` and `PutItem` on the table; `secretsmanager:GetSecretValue` on the secret.

Access logs of a load balancer or CDN would record the ticket in the URL. Leave the query string out, or keep them off.

## Messages

Connect to `/voice?ticket=...&lang=hi|en`. `lang` is optional and falls back to the event's language. Wait for `ready`, then send 16 kHz mono PCM16 frames of at most 16 KB (about 32 ms each is best) without a break, silence included. Speech comes back as 24 kHz mono PCM16.

On `interrupted`, drop any audio you have queued. After `plan` or `rsvp`, reload the invitation. An `error` is always followed by `end`, whose reason is `guest`, `done`, `ended`, `idle`, `time`, `replaced`, `restart` or `error`.

Limits: 4 minutes a call, 15 seconds without microphone audio, 45 seconds without speech, 8 calls an hour per household on each container.

## Run

    npm ci && npm test
    npm run image    # builds from the project root

The tests use a scripted model and a local HTTP/2 server. They never call AWS, so speech quality, Hindi pronunciation and the model's tool use still need a real call.

## Sources

Read on 17 December 2026. The event pages are written for Nova 2 Sonic; the migration guide says 2.5 has the same API, voices and languages.

- [Nova 2.5 Sonic model card](https://docs.aws.amazon.com/bedrock/latest/userguide/model-card-amazon-nova-2-5-sonic.html): model id, Regions, quota
- [Migration guide](https://raw.githubusercontent.com/aws-samples/amazon-ai-samples/main/speech-to-speech/amazon-nova-2.5-sonic/Getting_Started_and_Migrating_to_Nova_2.5_Sonic.md) and [prompting guide](https://raw.githubusercontent.com/aws-samples/amazon-ai-samples/main/speech-to-speech/amazon-nova-2.5-sonic/Nova_Sonic_2.5_Prompting_Guide.md)
- [Input events](https://docs.aws.amazon.com/nova/latest/nova2-userguide/sonic-input-events.html), [output events](https://docs.aws.amazon.com/nova/latest/nova2-userguide/sonic-output-events.html), [tools](https://docs.aws.amazon.com/nova/latest/nova2-userguide/sonic-tool-configuration.html), [interruptions](https://docs.aws.amazon.com/nova/latest/nova2-userguide/sonic-barge-in.html)
- [Voices](https://docs.aws.amazon.com/nova/latest/nova2-userguide/sonic-language-support.html), [Hindi script and voice prompts](https://docs.aws.amazon.com/nova/latest/nova2-userguide/sonic-system-prompts.html), [making the model speak first](https://docs.aws.amazon.com/nova/latest/nova2-userguide/sonic-cross-modal.html)
- [InvokeModelWithBidirectionalStream](https://docs.aws.amazon.com/bedrock/latest/APIReference/API_runtime_InvokeModelWithBidirectionalStream.html): 8-minute limit and permission
- [Node.js sample](https://github.com/aws-samples/amazon-nova-samples/tree/main/speech-to-speech/amazon-nova-2-sonic/sample-codes/websocket-nodejs): HTTP/2 settings
