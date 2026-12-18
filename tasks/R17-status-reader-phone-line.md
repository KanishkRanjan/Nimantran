---
id: R17
title: Status reader and phone line
priority: P2
lane: voice
owner: Backend person
status: todo
pr:
depends on: R07
---

## Goal

Nova Act reads public status pages; Amazon Connect provides a real phone number.

## Build

- Nova Act reads public status pages for a guest's train or flight. Public pages only; never sign in to a guest's account.
- Amazon Connect gives the helpline (R07) a real phone number, routed to the same agent. The number bills while it exists, so it sits behind a CDK context flag, as voice does.
- PRD risk: Indian numbers are hard to get on Connect. Ask which country's number to use.
