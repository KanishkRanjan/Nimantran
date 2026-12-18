---
id: R18
title: Event templates
priority: P0
lane: core
owner: unassigned in the PRD (core lane)
status: todo
pr:
depends on: none. Do this first: other lanes build on its names.
---

## Goal

The data model uses event, session and host, not wedding-only terms. A template sets each event's wording, schedule, roles and helpline knowledge. Wedding first, plus a light college fest or tech meetup template for the demo.

## Exists today

Everything says wedding: `weddingId`, `W#` keys, `wedding.save`, the `one` and `two` names, `start` as one ceremony time.

## Build

- Rename to event, session and host across `src/wedding.js`, `aws/src/`, `aws/voice/`, `web/`, keeping both backends passing. Keys move from `W#` to `E#` (nothing is deployed with real data yet).
- Sessions: an event has several, each with a time and a place.
- `aws/src/templates/wedding.js` and one of `fest.js` or `meetup.js`: words (Hindi and English), session types, roles, default helpline facts.
- Update `docs/data-model.md` from proposed to final.
- Split into stacked PRs if large: rename first, then sessions, then templates.

## Done when

Switching the control room to the second template changes its wording and schedule, with no code changes.

- Automated: the same event rendered with both templates gives different words and sessions; no `wedding` string in any identifier, key or route outside `templates/wedding.js` (a test can grep).
- Open question in the PRD: college fest or tech meetup.
