---
id: R10
title: Arrival alerts
priority: P0
lane: maps
owner: Backend person
status: todo
pr:
depends on: R08 (gates)
---

## Goal

When a guest enters the venue geofence, send their table, room and the next session time; alert hosts for VIP or older guests; update the live headcount.

## Exists today

Guests tap "We've reached" (`guestAct(token, 'arrived')`); hosts can mark arrival.

## Build

- Location Service tracker and a geofence per venue. Location only after consent, only on travel days, stopped at arrival.
- Geofence entry emits `guest.arrived` and runs the same `arrived` action.
- Message to the guest with table, room and next session; alert to hosts for `elder` or VIP.

## Done when

The "Nani ji just reached gate 2" alert fires and the headcount goes up.

- Automated: a faked geofence ENTER event marks the guest arrived once (twice is harmless), alerts hosts for an elder guest, and the headcount rises by the household size.
