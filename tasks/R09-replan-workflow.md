---
id: R09
title: Re-plan workflow
priority: P0
lane: flow
owner: Backend person
status: todo
pr:
depends on: none (uses R04 and R06 events once they exist)
---

## Goal

Step Functions moves the pickup, calls the guest, and alerts the hosts if the guest will miss a session.

## Exists today

Most of it. `Book` drafts and approves re-plans with host approval (`replan.draft`, `replan.approve`); `aws/src/flow/` follows every household with a voice note until it confirms, asks for help, times out or fails. Pickups are recomputed from arrivals (`packCars`).

## Build

- Start a re-plan from a disruption event (`radar.planb`, `news.match`, a simulated cancellation), not only by hand.
- After approval: move the pickup (R13 when it exists), offer the guest a call (voice lane's call ticket), and alert hosts when the new arrival is after the guest's first session.
- Keep every guarantee in `aws/src/flow/README.md`.

## Done when

A simulated cancellation is re-planned end to end, including a host approval step.

- Automated: a flow test from a simulated cancellation through approval to confirmed, with the pickup moved and the late-arrival alert sent.
- Chaos tests still pass.
