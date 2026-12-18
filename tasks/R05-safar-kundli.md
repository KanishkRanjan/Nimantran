---
id: R05
title: Safar Kundli (journey risk score)
priority: P0
lane: risk
owner: Backend person
status: todo
pr:
depends on: none
---

## Goal

Score each leg of a trip on everything that can break it, with a one-line reason. Safar Kundli is the one place risk lives. Fog is one hazard in it, not the headline.

## Hazards it covers

| Group | Hazards | Sources |
| --- | --- | --- |
| Weather | fog, heavy rainfall and flooding, cyclones, snow and ice, cold waves | NOAA and Open-Meteo history for the season; GDACS, WMO and SACHET for live alerts; `fogCheck` for trains on the fog list |
| Operations | airline cancellations and delays, train cancellations and diversions | DGCA monthly reports; railway notices |
| Booking | waitlists that may not clear | waitlist position (simulated, labelled on screen) |
| Road and news | road closures, strikes, landslides | News watch (R06) matches |

Every hazard goes through the same shape, so adding one is a data change, not a new feature.

## Exists today

- `web/fog.js`: `fogCheck(trip)` against the published fog cancellation list (see `docs/fog-data.md`). It's the only hazard checked today, and it becomes one input to `score()`.
- `web/host.js` shows a "Fog warning" banner. Once `score()` exists, that banner becomes a Safar Kundli risk banner naming whichever hazard is highest (UI lane).
- `web/plan.js`: `rank()` orders re-plan options by fixed rules.

## Build

- `aws/src/risk/score.js`: `score(leg, { now })` returns `{ score, band, reasons, sources }` (contract in `docs/lanes.md`).
- One small module per hazard in `aws/src/risk/hazards/`, each returning `{ hazard, level, reason, source }` or nothing. `score()` combines them; no hazard is special-cased.
- History tables in S3, loaded by a script with each table's source and date.
- Every number shown is computed here or cited. If an input is missing, say so in `reasons`; never invent it.

## Done when

Demo routes show ranked options, and every number shown is either computed by us or taken from a cited source.

- Automated: each hazard module with known inputs. At least a leg on the fog list, a leg under a heavy-rainfall alert, and a leg under a cyclone alert each score high with their own reason. A leg with no hazards scores low and says which checks ran. Every reason has a source.
- Open question in the PRD: name it "Safar Kundli" in the video or use a plain English name.
