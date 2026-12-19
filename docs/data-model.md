# Data model

One DynamoDB table (env `TABLE`), string keys `pk` and `sk`, TTL attribute `ttl`, stream `NEW_IMAGE`. Only `aws/src/store.js` and each lane's own state module build key strings. Every other module goes through those.

## Keys

Exact detail in [aws/DESIGN.md](../aws/DESIGN.md).

| pk | sk | Holds | Owner |
| --- | --- | --- | --- |
| `E#<eventId>` | `META` | `{ v, data }`: the event (below) and the book version | core |
| `E#<eventId>` | `G#00`..`G#31` | guests, sharded by guest id so any change fits one transaction | core |
| `E#<eventId>` | `R#<replanId>` | a re-plan | core |
| `E#<eventId>` | `OUT#<replanId>` | outbox, written with the approval | core |
| `E#<eventId>` | `O#<replanId>#<guestId>` | outreach state per household | flow |
| `E#<eventId>` | `CRASH#<replanId>` | demo crash switch | flow |
| `E#<eventId>` | `PLACE#<placeId>` | a gate, lot or landmark marked by the hosts; `ttl` copied from `META` ([aws/src/maps/README.md](../aws/src/maps/README.md)) | maps |
| `E#<eventId>` | `RAD#<guestId>#<mode>\|<number>\|<date>#<kind>` | booking radar reminder state: `scheduled` or `sent` ([aws/src/radar/README.md](../aws/src/radar/README.md)) | flow |
| `E#<eventId>` | `TRG#<id>` | a disruption event already turned into a re-plan draft ([aws/src/flow/README.md](../aws/src/flow/README.md)) | flow |
| `E#<eventId>` | `PICK#<guestId>` | the guest's pickup after an approved re-plan | flow |
| `E#<eventId>` | `NEWS#<storyId>` | matched story: headline, link, our summary, status, guest ids | risk |
| `NEWS` | `URL#<hash>` | one article's sorted form, so the model sees it once; 7 days | risk |
| `L#<ip-hash>` | ... | rate limits | core |
| `E#<eventId>` | `ARRIVE#<guestId>` | table, room and VIP set by the hosts, location sharing consent, the gate they came in by; `ttl` copied from `META` ([aws/src/maps/ARRIVALS.md](../aws/src/maps/ARRIVALS.md)) | maps |
| `E#<eventId>` | `FENCES` | which gate geofences were last written to Location Service | maps |
| `LIVE#<eventId>` | `<connectionId>` | an open live connection: `role`, and for a guest `guestId` and `shard`. Expires after two hours ([aws/src/live/README.md](../aws/src/live/README.md)) | ui |
| `U#<travellerId>` | `DOC#<docId>` | a forwarded invite card: `{ kind: 'invite', key, invite, at }`, every field `{ value, confidence, low }` ([aws/src/intake/README.md](../aws/src/intake/README.md)). `ttl` 7 days after its last session, or 90 days after upload | intake |

Every item expires 90 days after the last session starts.

Keys other lanes plan to add, each in the PR that writes them:

| pk | sk | Holds | Owner |
| --- | --- | --- | --- |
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

## Terms

| Term | Meaning | In code |
| --- | --- | --- |
| event | One gathering: a wedding, a fest, a meetup. Has a title, a venue, sessions and hosts | `eventId`, `book.meta`, `{ event }` in the views |
| session | One part of an event with its own time and place | `meta.sessions[]` |
| host | Someone who runs the event and gets alerts | `meta.hosts[]` |
| guest | A household invited to the event, with size, language, needs (`elder`), trip | `G#` shards |
| template | Wording, session names, role names and default helpline facts for a kind of event | `meta.template`, files in `aws/src/templates/` |
| traveller | A Mehmaan Mode user, across events and personal trips (R19) | `U#` |
| trip | One journey: mode, number, times, drop point | `guest.trip` |

`Book` (in `src/event.js`) is the code object for one event's guest book. Read and change it only through `read(eventId, fn)` and `change(eventId, fn)`.

## The event (`META.data`)

```js
{
  id, keyHash, created,
  template: 'wedding' | 'fest',
  title: 'Meera and Aarav',
  venue, city, lang: 'hi' | 'en',
  sessions: [{ id, type: 'arrival' | 'daytime' | 'evening' | 'main' | 'closing', name, start: 'YYYY-MM-DDTHH:MM', place }],
  hosts: [{ id, name, phone, role: 'lead' | 'coordinator' | 'helper' }],
  start
}
```

- `sessions`: 1 to 12, kept in time order. `name` and `place` may be empty: the page then shows the type's name, and the event's venue. Ids are kept when a host edits a session.
- `hosts`: 1 to 6. A guest's view carries only the first host and the first host with a phone, so the page can name one and show the Ring button for the other; the helpline's "ring the family" number is that same phone.
- `start` is computed: the first session. Every re-plan has to arrive before it.
- No session can be moved into the past, because the erase date runs from the last session. A session that is already over can stay.
- Sessions and hosts live inside META rather than as their own items: they are small, always read with the event, and keep any change inside one transaction.
- Session types and roles are the same for every event. A template only names them.
- `template` defaults to the first template (`wedding`). Saving without one keeps the current one.

## Templates

Templates are files in `aws/src/templates/<name>.js`, not table items, so switching an event's template is one `event.save` with a new `template` and needs no data change. Today: `wedding` and `fest` (college fest). Contract in [aws/src/templates/README.md](../aws/src/templates/README.md).

The host view carries `template: { hi, en }`, each `render(event, lang)`: `{ name, label, words, sessions, roles, schedule, facts, choices }`. The guest view carries the same without `facts` and `choices`. Pages, the voice note and the voice call take their event wording from there.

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
