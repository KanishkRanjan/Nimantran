---
id: R14
title: Works anywhere
priority: P2
lane: risk
owner: Backend person
status: todo
pr:
depends on: R18 (event time zone)
---

## Goal

GDACS and WMO alerts, time zones, and an overseas guest flow with a visa reminder.

## Exists today

Times assume IST: `mins()` in `src/wedding.js` adds `+05:30`.

## Build

- Event and guest time zones (core change, ask core lane).
- GDACS and WMO alerts into `score()`.
- Visa reminder with a link to the official site only. No visa advice.

## Done when

The London guest's flow works end to end in English, with pickup times in both time zones.
