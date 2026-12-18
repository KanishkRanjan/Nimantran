---
id: R11
title: Control room
priority: P0
lane: ui
owner: AI person (UI lane)
status: todo
pr:
depends on: a live channel (decide here); data from R05, R06, R10
---

## Goal

A live map of drivers and guests, the headcount, a news panel and alerts.

## Exists today

`web/host.html` and `host.js`: the hosts' page with guests, re-plans and cars. It loads on request; no live updates, no map.

## Build

- Choose the live channel (API Gateway WebSocket or AppSync Events) and record it in `docs/decisions.md`.
- Map of guests and drivers, headcount, news panel ("reported" and "confirmed" labels), alerts, simulated feeds labelled.
- All wording from the event's template (R18), so the template switch changes it.

## Done when

Every demo event shows up live without refreshing the page.

- Automated: the server side of the live channel (who receives which update; a guest never receives another guest's data).
- Manual: walk the demo script with the page open, note each update in the PR.
