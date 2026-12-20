# Architecture

Two parts: what runs today, and where each PRD feature plugs in. Read [aws/DESIGN.md](../aws/DESIGN.md) for the exact contract of what is already built.

## Today

One guest book per event. Hosts add guests and their trips; guests reply on their own invitation page; when a train or flight is cancelled, the hosts draft a re-plan with other routes, fixed rules assign seats, the hosts approve, and every affected household is followed until it confirms or asks for help.

The `Book` class (`src/event.js`) holds the rules; AWS runs everything around it:

```
AWS:         browser -> CloudFront -> S3 (web/)
                                   -> API Gateway -> ApiFn (aws/src/api.js) -> DynamoDB (aws/src/store.js)
                                   -> load balancer -> Fargate voice server -> Bedrock Nova Sonic   (off by default)
             approved plan -> DynamoDB stream -> StartFn -> Step Functions -> SQS -> OutreachFn -> Polly voice note -> S3
             guest answers -> DynamoDB stream -> WatchFn -> ends that household's wait
```

Rules that already hold and must keep holding:

- The book is the truth. Everything else follows it with conditional writes and never moves backwards.
- Fixed rules, not a model, choose routes and seats (`web/plan.js`). The model only reads out and records answers.
- Nothing is sent to guests automatically; the hosts press send on WhatsApp.
- `web/fog.js` checks a train against the published fog cancellation list ([fog-data.md](fog-data.md)). Fog is the only hazard checked today. Safar Kundli (R05) turns it into one input among several: heavy rain, cyclones, snow, airline reliability, waitlists and live alerts.

## Target (PRD)

Four layers, Bedrock in the centre:

```
Channels     voice call (Nova Sonic) · WhatsApp (End User Messaging) · host control room · guest Mehmaan Mode
Agents       RSVP agent · helpline agent (Knowledge Bases + Guardrails) · intake (Data Automation) · news sorter (Nova Lite)
             AgentCore for memory and traces
Workflows    re-plan (Step Functions) · booking radar (EventBridge Scheduler) · geofence and pickups (Location Service)
Data         DynamoDB (events, guests, trips) · S3 (history tables, invites, tickets) · live feeds (GDACS, WMO, SACHET, GDELT, RSS)
```

## Where each feature goes

| Req | Feature | Code | Builds on |
| --- | --- | --- | --- |
| R1 | RSVP voice call | `aws/voice/` new RSVP toolset | the existing call server, `guestAct('rsvp')` |
| R2 | Forward the card | `aws/src/intake/invite.js` | new |
| R3 | Clash detector | `aws/src/intake/clash.js`, route `POST /api/g/:id/clashes` in `clash-routes.js` | R2, R19 calendar; maps for leave-by time |
| R4 | Booking radar | `aws/src/radar/` | EventBridge Scheduler; feeds R9 |
| R5 | Safar Kundli | `aws/src/risk/` | `web/fog.js` as one hazard source of several |
| R6 | News watch | `aws/src/news/` | GDELT, RSS; feeds R9 and R11 |
| R7 | Guest helpline | `aws/src/helpline/`, served by `HelplineFn` to the guest page; calls through `aws/voice/` after R1 | Nova 2 Lite, Knowledge Bases on S3 Vectors with the event's own facts, Guardrails, OpenTelemetry traces in Transaction Search |
| R8 | Directions | `aws/src/maps/directions.js` | host-marked gates and landmarks |
| R9 | Re-plan workflow | `aws/src/flow/` | today's replan, approval and outreach |
| R10 | Arrival alerts | `aws/src/maps/arrivals.js`, `web/arrive.js` | today's `arrived` action, plus a Location Service tracker and a geofence per gate ([ARRIVALS.md](../aws/src/maps/ARRIVALS.md)) |
| R11 | Control room | `app/` (React, at `/room/`), `aws/src/live/` | today's host page, plus the live channel (API Gateway WebSocket at `/live`) |
| R12 | Forward the ticket | `aws/src/intake/ticket.js` | `trainNumber()` in `web/fog.js`, `setTrip` in `Book` |
| R13 | Shared pickups | `aws/src/maps/pickups.js`, route `GET /api/e/:id/pickups` in `pickups-routes.js` | `packCars()` in `web/plan.js` |
| R14 | Works anywhere | `aws/src/risk/`, time zones in core | IST is hard-coded today in `mins()` |
| R15 | Weather card | `aws/src/risk/weather.js`, route `POST /api/e/:id/weather` in `weather-routes.js` | NOAA, Open-Meteo |
| R16 | WhatsApp helpline | `aws/src/helpline/whatsapp.js` | R7 |
| R17 | Status reader, phone line | `aws/voice/` | R07 |
| R18 | Event templates | `aws/src/templates/`, rename in core | everything; do first |
| R19 | Year-round travel | `aws/src/intake/`, per-user data | R4, R5, R6, R12 |

## How the pieces talk

- Lanes don't call each other's internals. They use the contract functions in [lanes.md](lanes.md), or events.
- Events between lanes go through EventBridge on the default bus with source `nimantran.<lane>` and a `detail-type` named in [lanes.md](lanes.md) (`radar.planb`, `news.match`, `guest.arrived`, `helpline.handover`, `helpline.emergency`). The detail always carries `eventId`, never personal data beyond guest ids.
- The browser hears about changes through one live channel (R11): `aws/src/live/` forwards book changes and lane events to open pages. Pages still poll `GET` routes as a fallback.
