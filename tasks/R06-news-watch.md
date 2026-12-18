---
id: R06
title: News watch
priority: P0
lane: risk
owner: AI person
status: todo
pr:
depends on: none
---

## Goal

Pull GDELT and outlet RSS feeds, sort stories by type, match them to guests' routes, and label each "reported" or "confirmed".

## Exists today

Nothing.

## Build

- `aws/src/news/`: fetch on a schedule, classify with Nova 2 Lite (type: strike, closure, weather, accident, other; place; dates), match to guests' legs, store `NEWS#` items.
- "reported" until a second outlet or an official source says the same; then "confirmed".
- Store only headline, link and our own one-line summary.
- A replay mode that feeds stored real December 2025 coverage through the same path, labelled as a replay on screen.

## Done when

A replay of real Dec 2025 coverage flags the affected guests on the first day.

- Automated: the matcher and the reported-to-confirmed rule, with fixture stories and a faked classifier.
- Open question in the PRD: which Dec 2025 dates and routes to replay. Ask before choosing.
- PRD risk: the S3 copy of GDELT may be stale; check on day 1 and use GDELT's own feed if it is.
