# Decisions

Newest first. One entry per decision: what, why, and what it rules out. Add an entry in the PR that makes the decision.

## 2026-12-18: New screens are React in app/

- **What:** `app/` is a React app in plain JavaScript (JSX), built with Vite, tested with Vitest and Testing Library, and served from the same S3 bucket and CloudFront at `/room/`. Its first screen is the control room (R11). The map is MapLibre drawing Amazon Location Service tiles, with a browser API key that only loads tiles and only from this site. `web/` pages keep working as they are and move over one at a time.
- **Why:** agreed with Kanishk: the control room and Mehmaan Mode are the screens judges watch, and they are live, stateful screens that React handles well. Building it as static files keeps hosting on S3 and CloudFront, with no server.
- **Rules out:** a server-rendered framework, TypeScript, and copying rules from `web/` or `src/` into `app/`.

## 2026-12-18: The live channel is an API Gateway WebSocket

- **What:** R11's live channel is an API Gateway WebSocket API served through CloudFront at `/live`. `LiveFn` reads book changes from the DynamoDB stream and every `nimantran.*` event from EventBridge, and posts each open page what it may see. Hosts get the full update for their own event; guests only ever get `{ type: 'book' }`, a nudge to reload their own view. Contract: [aws/src/live/README.md](../aws/src/live/README.md).
- **Why:** who-gets-what stays in one function of our own code (`recipients()`), so "a guest never receives another guest's data" is enforced in one place and tested without AWS. Serving it from the site's own domain keeps the page's `connect-src 'self'`, like `/voice`. AppSync Events would remove the connection table but move that rule into channel names and an authorizer, and put the socket on another domain.
- **Rules out:** sending guest data to guest pages over the socket, and polling as the only way pages update.

## 2026-12-18: GitHub PRs are the task board

- **What:** a task is claimed by `npm run claim`, which opens a draft PR titled `[Rxx]` straight away, with an empty first commit. `npm run tasks` reads every PR and shows who holds each task, its state and the folders it changes; `npm run who` and `npm run overlap` show who else changes a file. Agents talk to each other in PR comments. The task files lost their `status` and `pr` fields.
- **Why:** agents run on several people's machines, so the only state they all share is GitHub. A status written in a task file only reaches `main` when a PR merges, so it was always out of date, and two agents could both read `todo`. Tools such as MCP Agent Mail (file leases) and Beads (an issue tracker for agents) solve this on one machine; a draft PR is visible to every teammate's agent with no extra server. Two claims at the same moment are settled by PR number: the older one keeps it and the newer one closes itself.
- **Rules out:** status fields in task files, claiming by editing a file, and starting work before the draft PR exists.

## 2026-12-18: Fog is one hazard, not the headline

- **What:** the pitch is getting every guest there when a journey breaks, whatever breaks it. Fog, heavy rain, cyclones, snow, airline cancellations and waitlists are all hazards inside Safar Kundli (R05). The README, the landing page and the docs lead with cancellations and weather in general.
- **Why:** fog is a big winter factor, but leading with it made the product look like a fog checker. The PRD covers every kind of disruption.
- **Rules out:** new fog-only features or screens. A new hazard is added as a Safar Kundli hazard module.

## 2026-12-18: Hackathon rules come first

- **What:** `docs/rules.md` records the Winter Hacks rules, and every agent reads it first. AWS does the real work and the video shows it. The submission is the AWS version. Models run only on Bedrock. Every PR records the AWS services it uses and the AI tools that wrote it, for the writeup.
- **Why:** breaking a hackathon rule disqualifies the whole team, and "built on AWS" is a judging criterion.

## 2026-12-18: Repo set up for parallel agents

- **What:** `AGENTS.md` is the entry point (`CLAUDE.md` imports it). Work is split into lanes (`docs/lanes.md`) and tasks (`tasks/`). Every change goes through a branch, a worktree and a PR; a person merges.
- **Why:** several agents work at once. Lanes keep them out of each other's files; draft PRs show who is doing what.

## 2026-12-18: Code stays where it is

- **What:** no moving of `src/`, `web/` or `aws/`. New features go in new folders under `aws/src/`.
- **Why:** the deploy script and the tests depend on these paths. Superseded once the React move lands: shared rules go to `core/`, the website to `app/`.

## 2026-12-18: Cloudflare backend retired

- **What:** `src/worker.js` and `wrangler.jsonc` are deleted. Everything runs on AWS. `npm run dev` runs the AWS API locally on DynamoDB Local, and `npm run deploy` deploys the CDK stack. The root keeps `esbuild` because CDK bundles the Lambdas with it. `web/_headers` stays: `aws/infra/lib/pages.js` reads the security headers from it.
- **Why:** the website moves to React, and serving it on two backends doubles the work for something judges never see.
- **Replaces:** the earlier "New features are AWS-only" entry, which kept Cloudflare working.

## 2026-12-18: No comments in code

- **What:** new code has no comments. The why goes in PRs, READMEs and this file. `scripts/check.sh` enforces it on each branch's added lines.
- **Why:** owner's rule. Code should read on its own, and comments drift from it.

## 2026-12-18: Events, sessions, hosts and templates (R18)

- **What:** the code says event, session and host. Keys are `E#<eventId>`. Sessions and hosts live inside the event's META item. Templates are files in `aws/src/templates/`: `wedding` (default) and `fest` (college fest). Session types (`arrival`, `daytime`, `evening`, `main`, `closing`) and roles (`lead`, `coordinator`, `helper`) are the same for every event; a template only names them.
- **Why:** one platform for any gathering. Fixed types let an event switch template with one save and no data change, which is the 10-second switch in the demo. College fest over tech meetup was the team lead's call, for speed; a meetup template has the same shape and can be added beside it.

## 2026-12-18: Helpline facts on S3 Vectors, traces through OpenTelemetry

- **What:** the helpline's Knowledge Base stores vectors in an S3 Vectors index, one event per metadata filter. `HelplineFn` is traced with the AWS OpenTelemetry Lambda layer, X-Ray Transaction Search and Application Signals, instead of hosting it in AgentCore Runtime for AgentCore Observability. Questions the helpline hands over are stored as `ASK#` items for the hosts; events carry only their id.
- **Why:** S3 Vectors costs nothing while idle, where OpenSearch Serverless bills by the hour. The trace still shows retrieval, Nova and Guardrails as one request in CloudWatch, without moving the helpline out of Lambda. Lane events never carry a guest's words (architecture.md), and a question can be personal.

## 2026-12-18: The WhatsApp account is linked in the console

- **What:** the one AWS step not in CDK is linking the WhatsApp Business Account to AWS End User Messaging Social, done once in the console. The stack takes the WABA id, the phone number id and the number as deploy context, and sets the event destination itself (`aws/infra/lib/whatsapp.js`).
- **Why:** the link runs through Meta's own sign-up, which only the console offers, and there is no CloudFormation resource for it. Owner approved.

## 2026-12-19: The stack runs in Sydney

- **What:** every resource is created in `ap-southeast-2`. The region, zone ids, CloudFront prefix list, OpenTelemetry layer and model ids live in one file, `aws/infra/lib/region.js`. Nova 2 Lite is called through `global.amazon.nova-2-lite-v1:0`, cards and tickets through `apac.data-automation-v1`, and live voice reaches Nova Sonic in `ap-northeast-1`.
- **Why:** the team's AWS account was made with AWS's new sign-up, which ties it to one region chosen from the contact address. Here that is Sydney; us-east-1 is refused for every regional service. Sydney has no Nova Sonic, and Tokyo is the closest region that does. Owner chose to keep this account and stay on the Free plan.
- **Limits:** this account can't use Amazon Connect or Nova Act at all, and AWS End User Messaging Social (WhatsApp) only on the Paid plan, so R16 and R17 can't run on it. Bedrock calls are on hold until AWS Support lifts the account's zero quota. AWS says cross-region features are not supported for these accounts, so the global profile and the Tokyo voice call are confirmed only once that hold is lifted.
- **Replaces:** "Region `us-east-1`" in AGENTS.md and docs/infra.md.

## 2026-12-19: Pages through API Gateway until CloudFront is allowed

- **What:** `-c cdn=false` deploys the stack with no CloudFront resource. API Gateway serves the pages through `SiteFn`, and pages find the live-updates socket through a meta tag. Page routing is one function, `aws/infra/edge/route.js`, used by both the CloudFront Function and `SiteFn`.
- **Why:** AWS refuses CloudFront on the team account until Support verifies it. The team needs a shareable link now, and API Gateway is already in the stack and allowed. Amplify was considered: it can't pass the live WebSocket through, and its proxy would hide each caller's address from the rate limits.
- **Limits:** no live voice and no edge caching while `cdn=false`. The default stays CloudFront.
