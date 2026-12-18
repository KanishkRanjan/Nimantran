# Data model

One DynamoDB table (env `TABLE`), string keys `pk` and `sk`, TTL attribute `ttl`, stream `NEW_IMAGE`. Only `aws/src/store.js` and each lane's own state module build key strings. Every other module goes through those.

## Today

Exact detail in [aws/DESIGN.md](../aws/DESIGN.md).

| pk | sk | Holds | Owner |
| --- | --- | --- | --- |
| `W#<eventId>` | `META` | `{ v, data }`: event details and book version | core |
| `W#<eventId>` | `G#00`..`G#31` | guests, sharded by guest id so any change fits one transaction | core |
| `W#<eventId>` | `R#<replanId>` | a re-plan | core |
| `W#<eventId>` | `OUT#<replanId>` | outbox, written with the approval | core |
| `W#<eventId>` | `O#<replanId>#<guestId>` | outreach state per household | flow |
| `W#<eventId>` | `CRASH#<replanId>` | demo crash switch | flow |
| `W#<eventId>` | `PLACE#<placeId>` | a gate, lot or landmark marked by the hosts; `ttl` copied from `META` ([aws/src/maps/README.md](../aws/src/maps/README.md)) | maps |
| `W#<eventId>` | `RAD#<guestId>#<mode>\|<number>\|<date>#<kind>` | booking radar reminder state: `scheduled` or `sent` ([aws/src/radar/README.md](../aws/src/radar/README.md)) | flow |
| `W#<eventId>` | `NEWS#<storyId>` | matched story: headline, link, our summary, status, guest ids (R06, moves to `E#` with R18) | risk |
| `NEWS` | `URL#<hash>` | one article's sorted form, so the model sees it once; 7 days | risk |
| `L#<ip-hash>` | ... | rate limits | core |
| `LIVE#<eventId>` | `<connectionId>` | an open live connection: `role`, and for a guest `guestId` and `shard`. Expires after two hours ([aws/src/live/README.md](../aws/src/live/README.md)) | ui |
| `U#<travellerId>` | `DOC#<docId>` | a forwarded invite card: `{ kind: 'invite', key, invite, at }`, every field `{ value, confidence, low }` ([aws/src/intake/README.md](../aws/src/intake/README.md)). `ttl` 7 days after its last session, or 90 days after upload | intake |

Every item expires 90 days after the event starts.

## Target: any event (R18)

Proposed. The R18 PR settles it and updates this file.

| Term | Meaning | Replaces |
| --- | --- | --- |
| event | One gathering: a wedding, a fest, a meetup. Has a template, a venue, a time zone, sessions, hosts | wedding, book |
| session | One part of an event with its own time and place: haldi, sangeet, a keynote | ceremony, `start` |
| host | Someone who runs the event and gets alerts | family, `host`, `hostPhone` |
| guest | A household invited to the event, with size, language, needs (`elder`, `stepFree`), trip | guest |
| template | Wording, session types, roles and helpline facts for a kind of event | (wedding words in code) |
| traveller | A Mehmaan Mode user, across events and personal trips (R19) | new |
| trip | One journey: legs, each with mode, number, times, booking status | `trip` |

Proposed keys:

| pk | sk | Holds | Owner |
| --- | --- | --- | --- |
| `E#<eventId>` | `META` | event, incl. `template`, `tz`, venue | core |
| `E#<eventId>` | `S#<sessionId>` | session | core |
| `E#<eventId>` | `H#<hostId>` | host | core |
| `E#<eventId>` | `G#00`..`G#31` | guests, unchanged | core |
| `E#<eventId>` | `PLACE#<placeId>` | gates, lots, landmarks marked by hosts | maps |
| `E#<eventId>` | `NEWS#<storyId>` | matched story: headline, link, our summary, status | risk |
| `E#<eventId>` | `KB#<factId>` | helpline facts: schedule, parking, menu, rooms | voice |
| `E#<eventId>` | `ASK#<ms>-<rand>` | a helpline question handed to the hosts: guest id, reason, the question | voice |
| `HELPLINE` | `SYNC` | a Knowledge Base sync is owed | voice |
| `E#<eventId>` | `WACODE#<guestId>` | the guest's WhatsApp helpline code | voice |
| `WACODE#<code>` | `CODE` | which event and guest a WhatsApp code belongs to | voice |
| `WA#<sha256 of number>` | `LINK` | which guest a WhatsApp sender is; the number itself is never stored | voice |
| `WAMSG#<hash>` | `SEEN` | a WhatsApp message already answered, kept 2 days | voice |
| `U#<travellerId>` | `TRIP#<tripId>` | a traveller's trip, event or personal | intake |
| `U#<travellerId>` | `RAD#<tripId>#<kind>` | booking radar reminder state | flow |
| `U#<travellerId>` | `DOC#<docId>` | a forwarded invite or ticket, fields with confidence | intake |

Templates are files in `aws/src/templates/<name>.js` (wedding first, then `fest` or `meetup`), not table items, so switching a template needs no data change.

## S3 objects

| Bucket (env) | Key | Holds | Owner |
| --- | --- | --- | --- |
| `RISK_BUCKET` | `history/climate.json` | weather history per place and month, counted from Open-Meteo | risk |
| `RISK_BUCKET` | `history/airlines.json` | DGCA cancellation rate per airline and month | risk |
| `RISK_BUCKET` | `alerts/latest.json` | live alerts from SACHET and GDACS, pulled every 30 minutes | risk |
| `RISK_BUCKET` | `notices/latest.json` | railway cancellation and diversion notices beyond the fog list | risk |

No guest data is stored in `RISK_BUCKET`.

## Rules

- A guest's trip, location and room are readable by that guest and the hosts only.
- Location history is deleted when the guest arrives; invites, tickets and locations are deleted after the event (`ttl`).
- Add your key prefixes to the tables above in the same PR as the code that writes them.
