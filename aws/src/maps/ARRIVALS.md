# Arrivals (R10)

When a guest crosses into a circle around a gate, the book marks them arrived. The hosts hear "Nani ji just reached Gate 2", their phones buzz for an older or VIP guest, and the guest's page shows their table, room and next session. Amazon Location Service does the tracking and the geofence check; `arrivals.js` does the rest.

```
guest page --POST /api/g/:id/location--> ApiFn --BatchUpdateDevicePosition--> tracker
                                                                                 | linked
                                                              geofence collection (one circle per gate)
                                                                                 | ENTER
                    EventBridge "Location Geofence Event" --> ArrivalFn --> change(): guest.arrived
                                                                         --> EventBridge nimantran.maps guest.arrived --> live channel --> hosts
```

## Privacy

- A guest's location reaches us only after they tap "Share my location" on their own page. That tap is the consent; it is stored with the time, and the server refuses a position without it.
- Only on travel days: the days of their trip (or the new route they chose), and the day before and the day of each session. Any other day the server refuses the position.
- It stops at arrival. The arrival deletes the guest's position history from the tracker, and the server refuses any later position. The guest can stop sooner; that also deletes the history.
- Positions go to the hosts of that event only, as `guest.location`. The live channel never sends a guest another guest's position (`aws/src/live/README.md`).
- Device ids are `<eventId>.<guestId>`, and geofence ids `<eventId>.<gateId>`. Neither holds a name or a number. The tracker keeps at most one stored position per 30 seconds (`TimeBased` filtering); every update is still checked against the geofences.

## Contract

Events, on the default EventBridge bus with source `nimantran.maps`:

| Detail type | Detail | Sent when |
| --- | --- | --- |
| `guest.location` | `{ eventId, guestId, lat, lng, simulated? }` | each position a guest shares, or a step of a simulated walk |
| `guest.arrived` | `{ eventId, guestId, gate, gateId, size, elder, vip, alert, simulated? }` | the first time a guest enters a gate's geofence. `gate` is the gate's English name. `alert` is `elder` or `vip`: the host pages buzz only for these |

A second ENTER for a guest who has already arrived changes nothing and sends nothing. An ENTER into another event's geofence is ignored.

Stored per event, next to the book:

| sk | Holds |
| --- | --- |
| `ARRIVE#<guestId>` | `table`, `room`, `vip` (set by the hosts), `sharing: { since }` while the guest shares, `gate` (the gate id they came in by). `ttl` copied from `META` |
| `FENCES` | `ids` and `sig` of the geofences last written, so they are rewritten only when the gates change |

Gates are read from the `PLACE#` items of R08 ([README.md](README.md)). Lots and landmarks get no geofence. Each gate gets a circle of 100 m.

## Routes

`arrival-routes.js` exports a route table that `aws/src/api.js` mounts, as `routes.js` does for directions.

| Route | Caller | Body | Returns |
| --- | --- | --- | --- |
| `GET /api/w/:id/arrivals` | host | | `{ guests: { [guestId]: { table, room, vip, sharing, gate } } }` |
| `POST /api/w/:id/arrivals` | host | `{ type: 'welcome.put', data: { guestId, table, room, vip } }` | `{ guests }`. Empty `table` or `room` clears it |
| `POST /api/w/:id/arrivals` | host | `{ type: 'walk.demo', data: { guestId, gate? } }` | `{ walked, gate, simulated: true }`. Moves the guest from 600 m out to the gate (the main gate by default) in 7 steps, through the real tracker, labelled simulated. The real geofence then fires |
| `GET /api/g/:id/arrival` | guest | | `{ arrived, travelDay, sharing }`, and after arrival also `{ gate: { en, hi }, table, room, next: { start, name, place } }`, their own only |
| `POST /api/g/:id/location` | guest | `{ lat, lng, accuracy?, consent? }` or `{ stop: true }` | `{ sharing }` |

`next` is the first session that hasn't started: from `meta.sessions` once R18 is in, otherwise the event's start and venue. `GET /api/health` returns `arrivals: true` when the tracker is set up.

## Screens

- Guest page (`web/guest.js`): on a travel day, "Share my location" with what it means. While sharing, "Stop sharing". After arrival, "Welcome! You came in at Gate 2." with their table, room and next session. Hindi and English.
- Host page (`web/host.js`): in a household's form, "At the venue" with table, room and VIP, and "Walk them to the gate (simulated)" for the demo. "Buzz me for older guests" asks the browser for notifications; an `alert` arrival then shows a notification and vibrates the phone.
- `web/arrive.js` holds the parts with no page: the location sharer (one position every 20 seconds at most), `urgent` and `notify`.

## Not covered

- A guest who taps "We've reached" by hand is marked arrived as before, but no `guest.arrived` event is sent, so the hosts' phones don't buzz for them. Sending it from that action belongs to core (`src/wedding.js`).
- Nothing is texted to the guest or the hosts. Everything shows on pages that are open, as the PRD's "nothing is sent automatically" rule asks.

## Tests

`aws/test/maps/arrivals.test.js` on DynamoDB Local with Amazon Location and EventBridge faked. `aws/infra/test/arrivals.test.js` for the resources and permissions. `test/arrive.test.js` for the sharer and alerts.
