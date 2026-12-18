---
id: R15
title: Weather card and cold-night planning
priority: P1
lane: risk
owner: AI person
status: todo
pr:
depends on: none
---

## Goal

Typical weather for the dates, a packing tip, and an estimate of heaters and blankets needed.

## Exists today

Nothing.

## Build

- `aws/src/risk/weather.js`: climate normals for the venue and dates from NOAA hourly station data or Open-Meteo history, with the source shown.
- Heaters and blankets from headcount and night lows, with the formula in the module's README.
- Typical weather, not a forecast. Say so on the card.

## Done when

The card shows climate figures with their source.
