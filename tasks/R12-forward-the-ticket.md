---
id: R12
title: Forward the ticket
priority: P1
lane: intake
owner: AI person
status: todo
pr:
depends on: R02 (same intake path)
---

## Goal

Read the PNR, train or flight number and arrival time; share them with the host with the guest's consent; set up a pickup.

## Exists today

Trips are typed in by hand. `trainNumber(text)` in `web/fog.js` reads a train number from text.

## Build

- `aws/src/intake/ticket.js`: `readTicket(file)` with Data Automation, fields with confidence.
- Consent step before anything goes to the host. Then the trip is saved with the existing guest trip fields.

## Done when

A forwarded ticket creates a pickup.

- Automated: a faked ticket read, consent given, ends with the guest's trip set and a pickup in the host view; without consent nothing reaches the host.
