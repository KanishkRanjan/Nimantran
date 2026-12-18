---
id: R11
title: Control room
priority: P0
lane: ui
owner: AI person (UI lane)
depends on: data from R05, R06, R10
---

## Goal

A live map of drivers and guests, the headcount, a news panel and alerts.

## Exists today

`web/host.html` and `host.js`: the hosts' page with guests, re-plans and cars. It loads on request; no live updates, no map.

## Build

- Live channel: API Gateway WebSocket at `/live`, decided in `docs/decisions.md`. Contract and privacy rule in `aws/src/live/README.md`.
- Map of guests and drivers, headcount, news panel ("reported" and "confirmed" labels), alerts, simulated feeds labelled. Built in React in `app/`, at `/room/`; positions arrive as `guest.location` and `driver.location` events (R10, R13).
- All wording from the event's template (R18), so the template switch changes it.

## Done when

Every demo event shows up live without refreshing the page.

- Automated: the server side of the live channel (who receives which update; a guest never receives another guest's data).
- Manual: walk the demo script with the page open, note each update in the PR.
