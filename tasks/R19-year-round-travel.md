---
id: R19
title: Year-round travel mode
priority: P1
lane: intake
owner: unassigned in the PRD (intake lane)
status: todo
pr:
depends on: R04, R05, R12
---

## Goal

Mehmaan Mode works for any trip, not only an event: a festival trip home, an exam, an interview. Same booking radar, risk score, news alerts and plan B.

## Build

- Trips live under the traveller (`U#<travellerId>`), with or without an event.
- A forwarded ticket with no event goes through the same radar, score and news matching.

## Done when

A forwarded Diwali train ticket gets the same reminders and risk card as a wedding trip.

- Automated: the same ticket as a personal trip and as an event trip produces the same schedules and the same score.
