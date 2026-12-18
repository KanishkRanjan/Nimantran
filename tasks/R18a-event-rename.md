---
id: R18a
title: Rename wedding to event
priority: P0
lane: core
owner: unassigned in the PRD (core lane)
depends on: none. First of the three R18 parts; every lane rebases on it.
---

## Goal

Part one of R18. The code names the gathering an event, not a wedding, so every lane builds on the final names.

## Exists today

`src/wedding.js`, `weddingId` everywhere, `W#` keys, `wedding.save` and `wedding.delete`, `POST /api/weddings`, `/api/w/<id>`, the host page at `/w/<id>`, and `{ wedding }` in the host and guest views.

## Build

- `src/wedding.js` becomes `src/event.js`; every import, the voice image and CDK follow.
- `weddingId` becomes `eventId`, `W#` becomes `E#`, `wedding.save` and `wedding.delete` become `event.save` and `event.delete`.
- Routes: `POST /api/events`, `/api/e/<id>` for hosts, the host page at `/e/<id>`. The views return `{ event }`.
- A test that fails on `wedding` in any identifier, key, route or file name outside `aws/src/templates/wedding.js`.

## Done when

All suites pass under the new names, and the naming test passes. Sessions and hosts are R18b; templates are R18.
