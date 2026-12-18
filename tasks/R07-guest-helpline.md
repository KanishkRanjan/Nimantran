---
id: R07
title: Guest helpline
priority: P0
lane: voice
owner: AI person
status: todo
pr:
depends on: R18 (helpline facts come from the template and the event)
---

## Goal

One number that answers questions about crowds, parking, schedule, rooms and food. Hands over to a host when unsure, and never shares other guests' details.

## Exists today

The voice server in `aws/voice/` (sessions, tickets, limits) can carry a helpline call.

## Build

- `aws/src/helpline/answer.js`: `answer({ eventId, guestId, channel, question })` returns `{ text, grounded, handover }`.
- Facts from Bedrock Knowledge Bases over the event's own entries (`KB#` items: schedule, venue notes, menu, parking).
- Bedrock Guardrails contextual grounding check on every answer, plus a personal-data filter. Ungrounded means handover.
- Emergency words: tell the caller to ring 112 and alert the hosts at once.
- Traces in AgentCore Observability.

## Done when

The four demo questions are answered from the event's data, and a question it can't answer goes to a host.

- Automated: with a faked model and faked Guardrails, the four questions return grounded answers; an unknown question and an "other guest's room" question hand over.
- Manual: the Guardrails handover on real Bedrock. This is one of the three AWS proof moments in the video, with the AgentCore trace.
