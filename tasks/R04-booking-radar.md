---
id: R04
title: Booking radar
priority: P0
lane: flow
owner: Backend person
status: todo
pr:
depends on: none
---

## Goal

A reminder when booking opens, a waitlist watch that checks whether Tatkal is worth trying as a backup, and a plan B list.

## Exists today

Nothing. Train status in the demo is a simulated feed, labelled on screen (PRD).

## Build

- `aws/src/radar/`: from a trip, work out the booking-open time (IRCTC: 60 days before for most trains; Tatkal the day before; cite the rule), and create one EventBridge Scheduler schedule per reminder.
- Waitlist watch on the simulated feed; when the chart is near and the ticket is still waitlisted, emit `radar.waitlist.stuck` and then `radar.planb` with ranked alternatives (R05 scores).
- Never books anything. Reminders only.

## Done when

Reminders are scheduled in EventBridge Scheduler, and a simulated waitlist that doesn't clear triggers plan B.

- Automated: given a trip and a fixed clock, the exact schedules created (faked Scheduler client); a stuck waitlist emits `radar.planb`.
- `aws/infra/test/radar.test.js`: the scheduler role can invoke only the radar function.
