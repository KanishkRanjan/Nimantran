---
id: R18b
title: Sessions and hosts
priority: P0
lane: core
owner: unassigned in the PRD (core lane)
depends on: R18a
---

## Goal

Part two of R18. An event has several sessions, each with its own time and place, and one or more hosts with a role, instead of one ceremony time, two names and one family.

## Exists today

After R18a: `one` and `two` names, `host` and `hostPhone`, and `start` as the one ceremony time.

## Build

- Event details: `title`, `template`, `venue`, `city`, `lang`, `sessions: [{ id, type, name, start, place }]`, `hosts: [{ id, name, phone, role }]`. `start` is kept, computed as the first session, because travel plans must arrive before it.
- The erase date runs from the last session.
- Host, guest, voice note and call wording read the new fields.

## Done when

An event with several sessions saves and reads back each one with its time and place; a re-plan arrives before the first session; the erase timer follows the last session.
