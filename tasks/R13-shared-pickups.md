---
id: R13
title: Travel desk and shared pickups
priority: P1
lane: maps
owner: Backend person
status: todo
pr:
depends on: none
---

## Goal

Group guests by the city they travel from. Combine pickups into shared cars with `OptimizeWaypoints`.

## Exists today

`packCars(arrivals, window = 60)` in `web/plan.js` groups arrivals at the same drop point within 60 minutes into 6-seat cars.

## Build

- `aws/src/maps/pickups.js`: build on `packCars` for grouping, then order each car's stops with Location Service `OptimizeWaypoints`.
- Travel desk view: guests grouped by origin city.

## Done when

Guests arriving at the same station within an hour of each other share a car.

- Automated: that exact case, plus a guest 61 minutes later getting another car.
