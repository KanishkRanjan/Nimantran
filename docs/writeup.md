# Nimantran: writeup draft

The text for the Winter Hacks submission form. Draft: a person checks every line against the deployed stack and the final video before pasting it in. Any line about a feature that isn't in the video comes out ([rules.md](rules.md), "Working beats more").

## The problem

Winter is peak season for Indian weddings and for festive travel home. It is also when journeys break: fog cancels trains across the north, cyclones and heavy rain hit the south and east, snow closes hill routes, flights are grounded and tickets stay waitlisted. A wedding with 400 guests from a dozen cities turns into hundreds of phone calls for the family: who is coming, how, whose train was just cancelled, who is lost outside the venue at night.

Nothing connects the host's plan with each guest's journey.

## What we built

Nimantran is an AI agent on AWS that gets every guest to the gathering, through cancellations, waitlists and bad weather, to the right gate.

- **Hosts** get a guest book that knows how everyone is travelling, an AI voice call that takes each household's RSVP in Hindi or English, and a live control room: map, headcount, alerts and news.
- **Safar Kundli** scores every leg of a journey on seasonal hazards (fog, heavy rain, cyclones, snow), airline cancellation rates, waitlist odds and live disaster alerts, each number computed by us or cited.
- **When a journey breaks**, News watch and the booking radar spot it, a re-plan is drafted with fixed seat and car rules, the hosts approve it, and every affected household is followed until it confirms.
- **Guests** forward their invitation card or ticket and it becomes a calendar entry, with clash warnings and leave-by times. A helpline answers "Is there parking?" or "I'm on Station Road, where do I go?" from the event's own facts, on the web or WhatsApp, and hands over to a family member when it isn't sure.
- **On arrival**, the guest's pin crosses the gate's geofence, the hosts hear "Nani ji just reached gate 2", and the headcount goes up.
- **Any event**: a template sets the wording, schedule and roles. Switching the control room from a wedding to a college fest takes one save and no code.

Rules we hold to: every call says it's an AI calling for the hosts; nothing books, pays or changes a ticket; one guest's details never reach another; simulated feeds are labelled on screen; in an emergency the guest is told to ring 112 and the hosts are alerted at the same moment.

## Where AWS fits

Everything runs in `us-east-1`, created by one AWS CDK stack.

| Service | What it does in Nimantran, and why |
| --- | --- |
| Amazon Bedrock, Nova 2.5 Sonic | The live RSVP and helpline call in Hindi and English: one low-latency speech-to-speech stream that listens, speaks and calls our tools |
| Amazon Bedrock, Nova 2 Lite | Writes helpline answers only from the event's facts, and sorts news headlines into type, places and dates: cheap, fast, good at short structured output |
| Bedrock Knowledge Bases + Titan Text Embeddings V2 | The hosts' facts for the helpline, filtered to one event on every lookup, with syncing and embedding managed for us |
| Amazon S3 Vectors | The Knowledge Base's vector store, costing nothing while idle |
| Bedrock Guardrails | Contextual grounding and relevance checks on every helpline answer plus PII blocking: "unsure means hand over to a host", enforced by AWS |
| Bedrock Data Automation | Reads forwarded invitation cards and train tickets, photo or PDF, Hindi or English, and returns each field with its own confidence score |
| Amazon Location Service | Venue search, routes with traffic for leave-by times, the quickest gate and landmark directions, shared-car stop order, control room map tiles, and trackers with a geofence per gate for arrivals |
| AWS Step Functions + Amazon SQS | Follow every household after a plan is approved, with retries, until it confirms or times out |
| Amazon EventBridge | Carries events between features (cancellations, news matches, arrivals, handovers) and runs the feed pulls every 30 minutes |
| EventBridge Scheduler | One timer per booking-window reminder, in Indian time, with no polling |
| Amazon Polly | A voice note in each household's language for its new plan |
| AWS Lambda | Runs the API and every feature: stateless work billed per request |
| Amazon API Gateway (HTTP and WebSocket) | The API, and the live channel that updates the control room without a refresh |
| Amazon DynamoDB + Streams | The guest book with conditional writes, and the stream that starts outreach and pushes changes to open pages |
| Amazon S3 + CloudFront | The site and the React control room, plus cards, tickets, voice notes and the hazard history tables |
| AWS Fargate + Elastic Load Balancing | The voice server that holds each live call's stream, switched on only for the demo |
| AWS End User Messaging Social + Amazon SNS | The WhatsApp helpline: AWS's own WhatsApp Business connection, giving the same answer as a call |
| Amazon Connect | A real phone number routed to the same helpline agent (behind a flag, because a number bills while it exists) |
| AWS X-Ray Transaction Search + CloudWatch Application Signals | A trace of every helpline answer: retrieval, model call and Guardrails verdict |
| AWS Secrets Manager, CloudWatch alarms, AWS CDK | Secrets, alarms on failures, and every resource created as code |

Public data processed on AWS: SACHET (NDMA) and GDACS alerts, WMO warnings, GDELT and RSS news, Open-Meteo weather history (CC BY 4.0), DGCA monthly airline cancellation reports, and the published winter fog cancellation list.

## How we built it

- Node 22 and plain JavaScript on Lambda; the control room in React with Vite.
- About 490 automated tests across five suites, run on every pull request with DynamoDB Local. Tests never call real AWS or a real model.
- Every change went through a pull request, with the AWS services it uses and the AI tool that wrote it recorded in the PR.

## AI tools used

- Claude Code (Claude Opus 5.5)
- Claude Code (Claude Sonnet 5.5), reviewed by Claude Opus 5.5

A person adds any other tool a team member used (for the PRD, design, video or voice-over) before submitting.

## Before pasting

- [ ] Every feature named above appears working in the video. Remove the ones that don't.
- [ ] The proof moments named in the video match this text.
- [ ] Amazon Connect and WhatsApp lines stay only if they were deployed and shown.
- [ ] Test count updated from the last `npm run check`.
