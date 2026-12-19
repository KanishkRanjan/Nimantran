# Outreach flow

`definition.asl.json` placeholders: `${QueueUrl}` (the outreach queue's URL) and `${SettleFunctionArn}` (WatchFn's ARN).

When a plan is approved, every household on it gets a voice note and is followed until it ends in exactly one state: `confirmed`, `help`, `noreply` or `failed`. The last two mean the family should ring them. Nobody is contacted automatically: the family still presses send on WhatsApp.

    approval -> table stream -> StartFn -> Step Functions, one child run per household -> FIFO queue -> OutreachFn -> waits
    guest answers -> table stream -> WatchFn -> ends the wait            last step of every run -> WatchFn closes whoever is left

`why` explains a `noreply` or `failed`: `timeout`, `novoice` (no voice note could be made), or the household no longer needs this plan: `removed`, `replaced` (a newer plan), `changed` (new journey or not coming), `arrived`.

## Why nobody is missed

- The book is the truth. Outreach items only follow it, by conditional writes: never backwards, and a final state never changes.
- The worker stores its task token first and reads the book second. So an answer at any moment is seen by the worker or by WatchFn.
- Giving up on someone is one transaction with a check that the book's version hasn't moved. A household that has confirmed can't be marked silent.
- Every step can be repeated. A repeat finds the work done, and a spent task token is ignored.
- If the queue gives up, the dead-letter queue closes the household. If the whole run dies, the list shows overdue households as needing a call an hour after the deadline, and the next change to the book saves that.
- If the book is erased, checks on its version stop anything being written back. Items also carry the book's expiry.

A final state describes this plan's outreach, not the guest for ever. Someone marked `noreply` can still confirm later, and the book will say so.

## Re-plan from a disruption

`replan.js` is `ReplanFn`. It starts a re-plan draft by itself, and finishes the job once the hosts approve.

    radar.planb | news.match | replan.simulated -> EventBridge rule -> ReplanFn -> draft in the book (status 'draft')
    host approves (replan.approve) -> OUT# item -> table stream -> StartFn (outreach, above) and ReplanFn (below)

- Draft: the first guest in `guestIds` who is coming and not yet here names the cancelled journey. `radar.planb` and `replan.simulated` bring `alternatives`; `news.match` and a simulated cancellation without them use the simulated feed in `radar/feed.js`. Options are labelled `(simulated)` when the event says `simulated: true`. A repeat of the same event (`detail.id`, or the EventBridge id) is ignored through a `TRG#<id>` item. Nothing reaches a guest until a host approves.
- After approval, for each household with a seat: the pickup is moved (`PICK#<guestId>`: `{ replanId, option, arr, drop, size, state: 'moved' }`; `io.movePickup` replaces this when R13 lands), a call is offered, and the hosts are alerted if the new arrival is after the first session (`io.firstSession`, the first of `meta.sessions` once R18 exists, else the ceremony start).
- Events, source `nimantran.flow`, each with `eventId` and a stable `id` so consumers can drop repeats: `host.alert { kind: 'replan.drafted', replanId, guestIds, simulated }`, `host.alert { kind: 'late.arrival', guestId, replanId, arr, sessionStart }`, `replan.call.offered { guestId, replanId, purpose: 'plan' }`. The call itself is a voice ticket with purpose `plan`, which the API signs when the guest taps Talk; no ticket is stored.
- The live channel carries both `host.alert` kinds to the hosts; `headline()` in `web/live.js` words them for the host page.
- Every step can be repeated: items are plain puts and events carry fixed ids. A failure makes the stream retry the record.

## Settings

| What | Value | Why |
| --- | --- | --- |
| Outreach queue | FIFO, visibility 120 s, maxReceiveCount 10 | Failed messages are brought back after 5, 10, 20, 30, then 60 s, so a 60 s crash uses about 5 tries. If the function can't do that, 120 s applies and a crash uses 2 |
| Dead-letter queue | FIFO, consumed by WatchFn, batch 5 with item failures | Each message must become a `failed` household |
| OutreachFn | timeout 20 s, 512 MB, batch 5, concurrency 4, item failures on | Visibility is 6 times the timeout. Polly allows 8 neural requests a second |
| StartFn stream | `OUT#` INSERT, 100 retries, 6 h max age, split on error, item failures on | Losing this record means a run never starts |
| WatchFn | timeout 60 s, 512 MB; stream `G#` MODIFY and REMOVE, item failures on | It also runs the last step for 800 households |
| `WAIT_SECONDS` (StartFn, optional) | default 21600 (6 h) | Shortened so it ends an hour before the first route leaves. Set it to 120 to show a timeout in a demo |

The map is distributed because an inline map runs at most 40 branches at once and shares one 25,000-event history. 800 households wait together, so concurrency is 1,000.

Voice: Polly `Kajal`, neural, `hi-IN` and `en-IN`. Notes hold no guest names, so one recording serves everyone on the same route while a worker stays warm. The S3 metadata `option` records the route, and the API plays a note only if it is still the household's route.

## Tests

    npm test                                              # from aws/
    SEEDS=2000 node --test test/flow/chaos.test.js        # longer storms; SEED=17 replays one

With the real DynamoDB and Step Functions engines, locally:

    docker run --rm -d --name nimantran-flow-ddb -p 127.0.0.1:8102:8000 amazon/dynamodb-local
    docker run --rm -d --name nimantran-flow-sfn -p 127.0.0.1:8103:8083 -e AWS_DEFAULT_REGION=us-east-1 -e AWS_ACCESS_KEY_ID=local -e AWS_SECRET_ACCESS_KEY=local -e LAMBDA_ENDPOINT=http://host.docker.internal:8104 -e SQS_ENDPOINT=http://host.docker.internal:8104 amazon/aws-stepfunctions-local
    FLOW_LOCAL=1 node --test test/flow/local.test.js
    docker stop nimantran-flow-ddb nimantran-flow-sfn

Step Functions Local can't run distributed maps, so that test runs the map inline. The distributed settings need a first run on AWS.

The sweep at the end of a run throws while any household is still waiting, so the state machine retries it until every household is final.
