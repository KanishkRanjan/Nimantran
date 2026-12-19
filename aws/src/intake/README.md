# Intake

Reads what a traveller forwards (invitation cards now; tickets in R12) with Amazon Bedrock Data Automation, and keeps the result per traveller. R03 (clash detector), R12 (forward the ticket) and R19 (year-round travel) build on the contract below.

## Contract

```js
import { storeInvite, readInvite, toCalendar, saveInvite } from './invite.js';

const file = await storeInvite({ travellerId, type: 'application/pdf', body });
const invite = await readInvite(file);
const entries = toCalendar(invite);
await saveInvite(file, invite);
```

`storeInvite({ travellerId, type, body })` puts the card in S3 and returns `file = { travellerId, docId, type, key }`. Types: `application/pdf`, `image/jpeg`, `image/png`, up to 10 MB. Ids are letters, digits and `-` only.

`readInvite(file)` runs Data Automation on the card, then looks every venue up in Amazon Location. It returns:

```js
{
  docId,
  event: Field,
  venue: Field,
  sessions: [{ name: Field, start: Field, end: Field, venue: Field }],
  review: ['sessions.1.start', 'venue'],
  blueprint: { name, confidence }
}
```

Every `Field` is `{ value, confidence, low }`:

- `value` is what the card says, or `null` when it says nothing. Dates are local times as printed, `YYYY-MM-DDTHH:mm` (or `YYYY-MM-DD` with no time). No time zone: that comes from the event (R14).
- `confidence` is Data Automation's own score, `0` to `1`. We never make one up: a field it gave no score gets `0`.
- `low` is `true` when `confidence` is under `LOW_CONFIDENCE` (0.7), when a date isn't a date, or when a value the card must have is missing (`event`, `venue`, a session's `name` and `start`). A session's `end` and `venue` may be empty without being low: many cards say "onwards", and a session without its own place is at the main venue. Low fields are kept and listed in `review` by path, so a screen can ask the traveller to check them. Nothing is dropped.
- A venue field also has `place: { lat, lon, label, placeId }` from Location's place search, or `null` when nothing was found. Location gives no score here, so there is none.

A file Data Automation doesn't match to the invite blueprint throws an error named `NotAnInvite`.

`toCalendar(invite)` returns one entry per session: `{ title, start, end, venue, place, confidence: { title, start, end, venue }, review }`. A session with no venue of its own takes the card's venue. `review` is `true` if any of its fields is low.

`saveInvite(file, invite)` writes the result to DynamoDB at `U#<travellerId>` / `DOC#<docId>` as `{ kind: 'invite', state: 'read', key, invite, at, ttl }`. A card that isn't an invite is saved with `state: 'unreadable'` and `invite: null`. Writing it twice leaves one item.

## Lambda

`IntakeFn` (`handler` in `invite.js`) takes `{ travellerId, docId, type }` for a card already stored by `storeInvite`, reads it and saves it. It returns `{ docId, state: 'read' | 'unreadable', review }`. Data Automation runs asynchronously; the function polls it every 2 seconds for up to 4 minutes. The same `docId` is the Data Automation client token, so a retried call doesn't start a second job.

## Storage and expiry

| Where | What | Gone after |
| --- | --- | --- |
| S3 `cards/<travellerId>/<docId>.<ext>` | the forwarded card | 90 days (bucket lifecycle) |
| S3 `bda/<travellerId>/<docId>/` | Data Automation's raw output | 1 day |
| DynamoDB `U#<travellerId>` / `DOC#<docId>` | the fields with confidence | 7 days after the last session, or 90 days after upload when the card has no date |

## The blueprint

`blueprint.json` is the Data Automation blueprint for invitation cards, deployed by `aws/infra/lib/intake.js`. It asks for the event, the main venue, and each session with its own venue when the card gives one. Cards in Hindi, English or both are read as printed; dates are turned into ISO form, with Devanagari numerals and Hindi month names understood. The project routes JPEG and PNG to the document blueprint, so a photo of a card and a PDF are read the same way.

## Environment

`INTAKE_BUCKET`, `INTAKE_PROJECT_ARN`, `INTAKE_PROFILE_ARN`, plus `TABLE`.

## Clashes (R03)

```js
import { clashes } from './clash.js';

const found = await clashes(calendar, { now });
```

`calendar` is the entries from `toCalendar` (any number of cards together; an entry may carry an `eventId`, which is echoed). Entries with no `YYYY-MM-DDTHH:mm` start are ignored; an entry with no end is taken as 3 hours long (`DEFAULT_HOURS`). Two entries clash when they overlap; ones that only touch don't, and a clash already over at `now` is dropped. Each clash is:

```js
{ first: { eventId, title, start, end, venue }, second: { ... }, overlapMinutes, city, leaveBy, travelMinutes }
```

- Same city: `leaveBy` is when to leave the first event to be at the second when it starts, `YYYY-MM-DDTHH:mm` local. It comes from Amazon Location `CalculateRoutes` (car) with a departure time: a first call departing 30 minutes before the start, then a second departing at the time the first one says is needed, so the duration is for the hour the traveller actually drives. The same venue gives `travelMinutes: 0`. A venue Location couldn't find gives `leaveBy: null` and a `reason`. A route that can't be found throws; no time is made up.
- Different cities: `{ first, second, overlapMinutes, cities, connections, connectionsSource }`. `connections` are up to 3 trains or flights that leave after the first event starts and arrive before the second, each `{ mode, name, number, from, to, departs, arrives, source }`. They come from a small table of fictional routes (`clash-connections.js`), labelled `source: 'demo routes data'`, until a real timetable source is wired. The list is empty when nothing fits.
- City comes from the place label Location returned, else the last part of the venue text.
- Times have no zone on a card; Location is called with `+05:30` (`OFFSET`) unless `offset` is passed.

The Location client is `io.routes` in `clash-route.js` (re-exported as `io` from `clash.js`); tests replace it. `IntakeFn` is allowed `geo-routes:CalculateRoutes`.

## Tests

`aws/test/intake/`. The three fictional cards in `fixtures/` (English PDF, Hindi PNG, mixed Hindi and English JPEG) come with the Data Automation output they are expected to produce (`*.bda.json`), and `fakes.js` plays Data Automation, S3 and Location from those files. The DynamoDB test runs on DynamoDB Local. `clash.test.js` uses fictional entries and a fake route client from `clash-fakes.js`.

## Tickets (R12)

```js
import { storeTicket, readTicket, saveTicket, shareTicket } from './ticket.js';

const file = await storeTicket({ travellerId, type: 'application/pdf', body });
const ticket = await readTicket(file);
await saveTicket(file, ticket);
await shareTicket({ travellerId, docId: file.docId, eventId, token, consent: true, edits: { arr: '2026-12-26T08:05' }, drop: 'Station' });
```

`readTicket(file)` returns `{ docId, mode, pnr, number, from, to, dep, arr, review, blueprint }`. Every field is `{ value, confidence, low }` as for invites. `mode` is `train` when `trainNumber()` from `web/fog.js` finds one five-digit number, `flight` when the number is an airline code and one to four digits (`6E2045`), otherwise `null` and `number` is low. `pnr` is low unless it is ten digits or six letters and digits. `dep` and `arr` must be `YYYY-MM-DDTHH:mm` Indian time and `arr` after `dep`, or they are low. Low fields are kept and listed in `review`. A file that matches no ticket blueprint throws `NotATicket`.

`TicketFn` (`handler` in `ticket.js`) reads and saves a stored ticket at `U#<travellerId>` / `DOC#<docId>` as `{ kind: 'ticket', state: 'read' | 'unreadable' | 'shared', ticket }`, expiring 7 days after arrival. It uses the same project as invites; the project holds both blueprints and the matched blueprint name decides which reader accepts the file.

### Consent

`shareTicket` does nothing, and returns `{ shared: false }`, unless `consent === true`. With consent it saves the trip through the book's guest `rsvp` action (so the trip rules apply, and a bad trip changes nothing), with the guest's size, city and elder flag kept. The drop defaults to Station for trains and Airport for flights, so the guest appears in the host's Pickups (`packCars`). A low field has to be corrected in `edits` (`number`, `dep`, `arr`) before sharing, or the call fails with `Check the ... before sharing`.

### Privacy

The PNR stays on the traveller's own `DOC#` item. It is not part of the trip, is not logged, and is never in the host or any guest view. Logs carry only the mode and counts. Sharing the PNR with the host needs a field on the guest in `src/event.js` (core lane); it is left out until core adds one.

## Year-round trips (R19)

`trips.js` keeps a trip under the traveller at `U#<travellerId>` / `TRIP#<tripId>` as `{ kind: 'trip', eventId, guestId, trip, cls, from, to, cityOfEvent, ttl }`, with `eventId: null` for a personal trip (a festival trip home, an exam, an interview). It expires 7 days after arrival.

- `saveTrip(travellerId, { tripId, eventId, guestId, trip, cls, from, to })`, `getTrip`, `listTrips`.
- `tripFromTicket({ travellerId, docId, eventId, guestId, edits, drop })` turns a read ticket (R12) into a trip, with the same checks as `shareTicket`: low fields must be corrected first. A personal trip has no host, so it needs no consent step; an event trip still goes to the host only through `shareTicket`.
- `watchTrip(travellerId, tripId, { target })` calls the booking radar (R04). A personal trip uses event id `U-<travellerId>` and guest id the traveller; an event trip uses its own. The schedules (kinds and times) are identical either way.
- `riskCard(travellerId, tripId, { now, data, stories })` is Safar Kundli's `score()` (R05) on the trip's leg. `stories` are News watch stories (R06); they are matched to the trip with `affected()` and passed on as `news`, the destination standing in for the event's city. The score is identical for a personal and an event trip.

Radar state for a personal trip lives at `E#U-<travellerId>` in the radar's own items; it carries no names or phones.
