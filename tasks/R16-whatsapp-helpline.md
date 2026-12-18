---
id: R16
title: WhatsApp helpline
priority: P0
lane: voice
owner: AI person
status: todo
pr:
depends on: R07
---

## Goal

The same helpline agent over WhatsApp, using AWS End User Messaging.

## Exists today

Hosts send invitation links on WhatsApp by hand. No inbound messages.

## Build

- `aws/src/helpline/whatsapp.js`: inbound message to `answer({ channel: 'whatsapp', ... })`, reply through End User Messaging.
- Map the sender's number to the guest without exposing it in logs.

## Done when

A question on WhatsApp gets the same answer as on a call.

- Automated: the same question through both channels returns the same `answer` text.
- Meta's WhatsApp sender setup can be slow, so start it early. If it is stuck, say so in the PR.
