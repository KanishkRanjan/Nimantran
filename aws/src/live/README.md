# Live updates (R11, lane ui)

Every open host page and guest page holds one WebSocket. When something changes, the page hears about it within about a second instead of waiting for its next poll.

```
book change -> DynamoDB stream ─┐
                                ├─> LiveFn (fanout.js) -> API Gateway WebSocket -> CloudFront /live -> browser
lane event  -> EventBridge ─────┘
```

## Opening a connection

The browser opens `wss://<site>/live` (`web/live.js`) and offers two subprotocols: `nimantran-live` and a pass, `host.<eventId>.<host key>` or `guest.<eventId>.<guest token>`. A WebSocket can't carry an `Authorization` header, so the pass rides in `Sec-WebSocket-Protocol`. It is never put in the URL, so it stays out of access logs and browser history.

`connect.js` checks the pass against the book with `read()`: a host key must hash to the event's `keyHash`, a guest token must belong to a guest. Anything else gets 403 and nothing is stored. An accepted connection is one item:

| pk | sk | Holds |
| --- | --- | --- |
| `LIVE#<eventId>` | `<connectionId>` | `role` (`host` or `guest`), and for a guest `guestId` and `shard` (`G#nn`). `ttl` two hours on, API Gateway's longest connection |

There is no `$disconnect` handler. A closed connection is deleted the first time a post to it fails with `GoneException`, or by its `ttl`.

## Who hears what

`recipients()` in `fanout.js` decides this, and its tests are the "Done when" check.

| Change | Hosts of that event get | Guests of that event get |
| --- | --- | --- |
| `META` (event details, or the book being erased) | `{ type: 'book' }` | every guest: `{ type: 'book' }` |
| `G#nn` (a guest shard) | `{ type: 'book' }` | guests in that shard: `{ type: 'book' }` |
| `R#<replanId>` | `{ type: 'book' }` | nothing |
| `O#<replanId>#<guestId>` (outreach state) | `{ type: 'outreach', replanId }` | that guest only: `{ type: 'book' }` |
| any EventBridge event with source `nimantran.*` and `detail.eventId` | `{ type: 'event', kind: <detail-type>, source, at, detail }` (detail without `eventId`) | nothing |

The rule that keeps guests apart: **a guest connection only ever receives `{ type: 'book' }`**, a nudge with no data in it. The page then reloads its own view through the API with its own token. `recipients()` enforces this for every message, even if an update addresses a guest with more. Hosts may see everything about their own event, and nothing about another.

Messages to one connection are de-duplicated per batch, so a 32-shard approval sends each page one nudge.

## For other lanes

To show something in the hosts' control room, put an event on the default bus with source `nimantran.<lane>`, a `detail-type` from [docs/lanes.md](../../../docs/lanes.md), and `eventId` in the detail. No code here has to change. Keep guest names and phone numbers out of the detail: guest ids only. The control room looks names up from the book it already holds. A position (`guest.location`) may carry `lat` and `lng`, because only the event's hosts receive it; sharing it at all needs the guest's consent, on travel days only (PRD, R10).

`web/live.js` turns `news.match`, `guest.arrived`, `radar.planb` and `radar.waitlist.stuck` into one line each for the host page, with simulated feeds labelled. Other kinds still refresh the page. The control room (`app/`) also shows `news.match` in its news panel and puts `guest.location` and `driver.location` on its map.

## Limits

- The table stream already has two readers (StartFn, WatchFn). LiveFn is a third. DynamoDB may throttle reads beyond two per shard; Lambda retries, so updates can arrive a little later but are not lost while they are under five minutes old.
- LiveFn starts at `LATEST` and drops records older than five minutes. A page that missed something catches up when it reconnects: every `open` reloads the view.
- Pages keep their 15-second poll, so they still update if the live channel is down. `GET /api/health` says `live: true` only on a stack that has it.
