---
id: R08
title: Directions
priority: P0
lane: maps
owner: Backend person
status: todo
pr:
depends on: none
---

## Goal

A Google Maps link to the correct gate for every guest. Guests who find maps confusing can call the helpline for spoken directions by landmark.

## Exists today

The venue is a text field. Nothing else.

## Build

- `aws/src/maps/`: hosts mark gates, parking lots and landmarks (`PLACE#` items).
- `directions(eventId, from)` returns the Maps link to the right gate and short landmark steps, in the guest's language.
- The helpline (R07) calls `directions` for "I'm on this street, where do I go?".
- Step-free route when the guest asks or `stepFree` is set.

## Done when

The lost guest in the demo reaches gate 2.

- Automated: from the demo street, the steps end at gate 2 via lot B; the link points at gate 2's coordinates.
- Open question in the PRD: which venue and city for the demo map.
