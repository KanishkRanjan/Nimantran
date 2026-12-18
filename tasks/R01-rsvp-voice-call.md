---
id: R01
title: RSVP voice call
priority: P0
lane: voice
owner: AI person
status: todo
pr:
depends on: none
---

## Goal

Nova Sonic calls the guest in Hindi or English and records attendance, headcount, travel mode and train or flight number, with no manual entry.

## Exists today

- `aws/voice/` runs a live browser call with Nova 2.5 Sonic, but only to read out a re-plan and confirm it (`get_plan`, `confirm_plan`, `ask_for_help` in `tools.js`).
- Guests reply on the web page through `guestAct(token, 'rsvp', { rsvp, size, elder, city, trip })` in `src/wedding.js`.

## Build

- An RSVP toolset in `aws/voice/` next to the plan tools: the call picks the toolset from the ticket.
- Tools save through `change()` and the existing `rsvp` action. The guest comes from the ticket, never from the model.
- The call opens with "an AI calling on behalf of the hosts".
- Server-side checks, as `confirm_plan` has: headcount in range, a train or flight number that `trainNumber()` or the flight pattern accepts, read back before saving.

## Done when

A Hindi test call fills in the guest's record live, with no manual entry.

- Automated: a scripted-model test in `aws/voice/test/` that answers in Hindi and ends with the guest's `rsvp`, `size`, `trip.mode` and `trip.number` saved.
- Manual: one real Hindi call on the deployed stack; note latency and Hindi quality in the PR (PRD risk: fall back to Transcribe + Polly if it fails).
