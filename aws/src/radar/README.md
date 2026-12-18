# Booking radar (R04)

Reminders for when a train's booking opens, a waitlist watch on a **simulated** status feed, and a plan B list when a waitlisted ticket is still stuck near chart time. The radar never books, pays for or changes a ticket. It only tells people.

    watch(trip)  -> EventBridge Scheduler, one at() schedule per reminder -> RadarFn fires
    open         -> radar.due { kind: 'open' }
    tatkal       -> radar.due { kind: 'tatkal', waitlisted }        skipped if the feed says confirmed
    chart        -> radar.waitlist.stuck, then radar.planb          only if the feed still says WL

## Rules and sources

Read on 18 Dec 2026. If Indian Railways changes them, change `rules.js` and its tests together.

| Rule | Value in `rules.js` | Source |
| --- | --- | --- |
| Advance reservation period | 60 days before the journey date, journey date not counted, opens at 08:00 IST | IRCTC Terms and Conditions, "Service Hours": "Opening day booking: (60 days in advance, excluding the date of journey) will be available only after 8 AM." <https://contents.irctc.co.in/en/Terms%20and%20conditions.pdf>. Cut from 120 to 60 days from 1 Nov 2024: All India Radio News, 17 Oct 2024, <https://www.newsonair.gov.in/railways-reduces-time-limit-for-advance-ticket-booking-from-120-to-60-days> |
| Tatkal | 1 day before the journey date, 10:00 for AC (2A, 3A, CC, EC, 3E), 11:00 for non-AC (SL, FC, 2S) | IRCTC Tatkal FAQ, question 6, <https://contents.irctc.co.in/en/tatkal_faq.pdf>, and the same Terms and Conditions |
| First chart | 8 hours before departure; trains leaving from 05:00 to before 14:00 are charted at 21:00 the day before | All India Radio News, 29 Jun 2025, <https://newsonair.gov.in/railway-board-to-prepare-reservation-charts-8-hours-prior-to-train-departure/> (rolled out in phases) |

Choices on top of the rules:

- The waitlist is checked `WATCH_LEAD_MINUTES` (60) before the chart, so there is still time to act.
- With no class on the trip, the Tatkal reminder uses the earlier AC time.
- Dates count from the guest's own departure. The rules count from the train's originating station; for a guest boarding after midnight on a train that left the day before, the real opening day is a day earlier. Some day intercity trains have a shorter period than 60 days; the radar does not know them.
- Reminders whose time has passed are not scheduled. Only trains are watched.

## Contract

`handler(event, context)`, Lambda `RadarFn`:

- `{ watch: { eventId, guestId, trip } }`: `trip` is the book's trip (`mode`, `number`, `dep` as `YYYY-MM-DDTHH:MM` Indian time) plus an optional `cls` (`3A`, `SL`, ...). Creates up to three schedules in group `RADAR_GROUP`, named `rad-<kind>-<24 hex>` (a hash of event, guest, trip and kind), `at(...)` in `Asia/Kolkata`, deleted after they run. Safe to repeat. Returns `[{ kind, at, name }]`.
- `{ fire: { eventId, guestId, kind, trip } }`: what each schedule sends. Safe to repeat: once a reminder is marked sent it does nothing.

Events go to the default EventBridge bus, source `nimantran.radar`. Every detail has `eventId`, `guestIds` and `id` (the schedule name; the same on a retry, so consumers can drop repeats). No names, phones or the guest's own trip.

| detail-type | detail |
| --- | --- |
| `radar.due` | `{ eventId, guestIds, id, kind: 'open' }` or `{ ..., kind: 'tatkal', waitlisted: boolean, simulated: true }` |
| `radar.waitlist.stuck` | `{ eventId, guestIds, id, chartAt, simulated: true }` |
| `radar.planb` | `{ eventId, guestIds, id, alternatives: [{ rank, mode, number, dep, arr, simulated, score?, band?, reasons?, sources? }], simulated: true }` |

A failure between `radar.waitlist.stuck` and `radar.planb` is retried as a whole, so `stuck` may arrive twice with the same `id`.

Plan B ranking: `io.score` is R05's `score(leg, { now })` (see [docs/lanes.md](../../../docs/lanes.md)); a leg is `{ mode, number, dep, arr }`. Lowest score first, then earliest arrival. Until R05 is merged and wired in, `io.score` is `null` and alternatives are ranked by arrival alone with no score shown.

## Simulated feed

`feed.js` stands in for a live train status feed, and every answer says `simulated: true` and `source: 'Simulated waitlist feed'`; screens must show that label. Fictional trains: `90101` stays waitlisted (plan B), `90102` is confirmed, `90103` is RAC; any other number is `unknown`. Alternatives are four fictional legs after the guest's departure.

## State

`E#<eventId>` / `RAD#<guestId>#<mode>|<number>|<date>#<kind>`: `{ state: 'scheduled' | 'sent', at, schedule, ttl }`, kept 90 days after the departure. See [docs/data-model.md](../../../docs/data-model.md).

## AWS

- EventBridge Scheduler, group `nimantran-radar`. Role `RadarSchedulerRole` may only `lambda:InvokeFunction` on `RadarFn`, and only Scheduler in this account may assume it.
- `RadarFn` may `scheduler:CreateSchedule` in its group, pass that one role to Scheduler, `events:PutEvents` on the default bus, and `GetItem`, `Query`, `UpdateItem` on the table.
- Env: `RADAR_GROUP`, `RADAR_ROLE_ARN`. The function targets itself with `context.invokedFunctionArn`, because its own ARN in its environment would be a circular reference.

## Tests

    node --test test/radar/*.test.js      # from aws/, DynamoDB Local on 8101
