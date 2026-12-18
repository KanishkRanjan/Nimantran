---
id: R03
title: Clash detector
priority: P0
lane: intake
owner: AI person
status: todo
pr:
depends on: R02
---

## Goal

Flag events that overlap. Same city: a leave-by time based on traffic at that hour. Different cities: a connecting train or flight.

## Exists today

Nothing.

## Build

- `aws/src/intake/clash.js`: `clashes(calendar, { now })` returns overlaps, each with `leaveBy` (same city) or `connections` (different cities).
- Travel time from Location Service routes with a departure time, through an injected client.
- Connections for different cities: from the demo routes data (labelled as such) until a real source is wired.

## Done when

The 27 Dec clash shows a leave-by time.

- Automated: Rohit's three fictional cards give exactly one clash on 27 Dec, with a leave-by time computed from a faked route duration.
