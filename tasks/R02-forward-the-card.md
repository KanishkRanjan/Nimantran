---
id: R02
title: Forward the card
priority: P0
lane: intake
owner: AI person
status: todo
pr:
depends on: none
---

## Goal

A guest forwards invite images or PDFs. Bedrock Data Automation pulls out the sessions, dates and venue. Location Service puts the venue on the map.

## Exists today

Nothing.

## Build

- `aws/src/intake/invite.js`: `readInvite(file)` returns `{ event, sessions: [{ name, start, end, venue }], venue }`, every field `{ value, confidence }`.
- A Data Automation blueprint for invite cards, defined in `aws/infra/lib/intake.js`.
- Venue to coordinates through Location Service place search.
- Files land in S3 under the traveller's prefix and expire after the event.
- Three fictional sample cards in `aws/test/intake/fixtures/` (Hindi, English, mixed).

## Done when

Three sample cards become calendar entries, with a confidence score shown for each field.

- Automated: `readInvite` with a faked Data Automation response maps every field and keeps its confidence; low confidence is flagged, not dropped.
- Manual: the three cards through real Data Automation; paste the confidence scores in the PR. This is one of the three AWS proof moments in the video.
