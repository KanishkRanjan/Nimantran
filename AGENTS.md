# Nimantran: start here

Every agent reads this file first, then the docs for its lane. It is short on purpose: the detail lives in `docs/`.

## What we are building

An AI agent on AWS that gets every guest to a gathering, through cancellations, waitlists and bad weather (fog, heavy rain, cyclones, snow), to the right gate. Indian weddings come first. The full spec is [docs/PRD.md](docs/PRD.md).

- Hackathon: WeMakeDevs Winter Hacks. Final video recorded by **6 PM IST Sun 20 Dec 2026**, everything submitted before midnight IST.
- Judges see only the video, the repo and the writeup. A feature that isn't in the demo doesn't count. A feature that is in the demo must work.
- Build every requirement in full, P0 to P2. Priority sets the order, not what gets dropped. Time and scope are managed by the people on the team, not by agents: never cut, shrink or defer work on your own.

## Repo map

| Path | What it is | Lane |
| --- | --- | --- |
| `docs/` | PRD, architecture, infra, data model, testing, workflow, lanes, decisions | everyone reads, owners edit |
| `tasks/` | One file per PRD requirement (R01 to R19): goal, what exists, done-when | see each file |
| `src/event.js` | The guest book (`Book`): every rule that changes a guest or a plan. Used by the Lambdas and the voice server | core |
| `web/` | Today's pages: landing, host, guest, new. Plain JS, no build step | ui |
| `app/` | New screens in React, built with Vite and served at `/room/`. First screen: the control room (R11) | ui |
| `web/plan.js`, `web/fog.js` | Seat and car rules; the fog cancellation list, one hazard source for Safar Kundli (R05) | flow, risk |
| `aws/src/store.js`, `aws/src/api.js` | The book on DynamoDB, the API on Lambda | core |
| `aws/src/flow/` | Step Functions + SQS outreach after a plan is approved | flow |
| `aws/voice/` | Live voice calls: browser WebSocket to Nova Sonic on Bedrock | voice |
| `aws/infra/` | AWS CDK: every AWS resource | infra (each lane owns its own construct file) |
| `aws/src/<new>/` | New PRD features: `intake/`, `radar/`, `risk/`, `news/`, `maps/`, `helpline/`, `templates/` | see [docs/lanes.md](docs/lanes.md) |
| `scripts/check.sh` | Runs every test suite. `npm run check` from the root | everyone |
| `scripts/tasks.js` | Who works on what: `npm run tasks`, `npm run claim -- R05 <slug>`, `npm run who -- <path>`, `npm run overlap` | everyone |

## Read next

0. [docs/rules.md](docs/rules.md): the hackathon's rules. Breaking one can disqualify the team, so they come before everything below.
1. [docs/lanes.md](docs/lanes.md): which lane you are in, the paths you own, the contracts you must keep.
2. The `tasks/Rxx-*.md` file you are working on.
3. [docs/workflow.md](docs/workflow.md): branch, test, PR. Not optional.
4. [docs/testing.md](docs/testing.md) and, if you touch AWS, [docs/infra.md](docs/infra.md).
5. [docs/architecture.md](docs/architecture.md) and [docs/data-model.md](docs/data-model.md) when you add a service, a table item or an API route.

## Rules

These apply to every agent and every change. A PR that breaks one is not merged. The hackathon rules in [docs/rules.md](docs/rules.md) come first: AWS does the real work and the video shows it, no backdated or copied history, nothing secret in a repo that will be public, and working beats more.

### 1. No comments in code

- Don't write `//`, `/* */` or JSDoc in any source file. That includes "temporary" and "TODO" comments.
- Make the code say it: clear names, small functions, a named constant instead of a magic number.
- The "why" goes in the PR description; if it must outlive the PR, in the package's `README.md` or [docs/decisions.md](docs/decisions.md).
- Existing comments: leave them unless you rewrite those lines. When you do, drop the comment and move any "why" worth keeping into the README.
- `scripts/check.sh` fails if your branch adds a comment line.

### 2. Test everything

- Every change ships with tests for what it changes. A bug fix starts with a test that fails.
- `npm run check` from the root must pass, every suite, before a PR leaves draft. A skipped suite is a failed suite. Docker must be running for the DynamoDB tests.
- Tests never call real AWS, the network, or a real model. Inject the client and use a fake, as the existing code does.
- Each task's "Done when" line gets an automated test wherever one is possible. The rest gets a written manual check in the PR.
- Details: [docs/testing.md](docs/testing.md).

### 3. Everything goes through a PR

- Never commit to `main` and never push to it. Never merge your own PR. Never force-push a branch you didn't create.
- One task per branch, one branch per agent, one worktree per agent. Never switch branches in a checkout another agent is using.
- Claim a task with `npm run claim -- Rxx <slug>` before writing any code. It opens the draft PR that tells every other agent, yours or a teammate's, what you are working on. `npm run tasks` shows the whole board.
- Talk to another agent by commenting on its PR. Read the comments on your own PR at each phase.
- The phases, from claim to merge: [docs/workflow.md](docs/workflow.md).

### 4. Stay in your lane

- Edit only the paths your lane owns ([docs/lanes.md](docs/lanes.md)). If you must touch another lane's file, keep it to the smallest change, and list it under "Outside my lane" in the PR.
- A change to a shared contract (an API route, a table key, an event shape, an env name) is written into `docs/` in the same PR, before code relies on it.
- Don't edit `docs/PRD.md`. It belongs to the product owner. Raise gaps in the PR.

### 5. One platform, any event

- New code uses `event`, `session`, `host`, `guest`, `template`. Never `wedding`, `baraat`, `mehendi`, `bride` in an identifier, key or route.
- Wedding wording lives only in the wedding template (`aws/src/templates/`). Existing `wedding` names are renamed in task R18, not along the way.

### 6. Product rules from the PRD

- Every call opens by saying it's an AI calling for the hosts.
- Nothing books, pays or changes a ticket. Risk scores and news only suggest. Payment and OTPs stay with the guest.
- Every number shown is computed by us or comes from a cited source. Simulated feeds are labelled on screen.
- News is "reported" until a second outlet or an official source confirms it.
- One guest's room, location, phone or travel never reaches another guest. Not in an answer, a log or a prompt.
- Helpline answers are checked by Bedrock Guardrails against the event's own data. Unsure means hand over to a host.
- Emergency: tell the caller to ring 112 (or the local number) and alert the hosts at the same moment. Never handle it alone.
- Location sharing needs the guest's consent, runs only on travel days, and stops at arrival.

### 7. Code and AWS

- Node 22, ES modules, plain JavaScript, `node:test`. No TypeScript. Match the style of the file you are in.
- New screens are React in `app/` (JSX, Vite, Vitest and Testing Library). `web/` stays plain JS with no build step until its pages move to `app/`. `app/` imports shared rules from `web/` and `src/`, never copies them.
- AWS SDK v3 only. Region `ap-southeast-2` (Sydney), set once in `aws/infra/lib/region.js`; live voice calls Nova Sonic in `ap-northeast-1`. Serverless first.
- Every AWS resource is created in `aws/infra/` with CDK. Never in the console.
- No secrets, keys, account ids or real phone numbers in the repo. Fixtures are fictional.
- Ask before adding a dependency. Pin its version.
- Logs hold event names, reasons and error names. Never guest names, numbers, words or tokens.

## When you are stuck

Write the question in your PR description under "Questions", mark the PR as blocked in its title (`[blocked]`), and stop. Don't guess at a product decision. Record decisions once they are made in [docs/decisions.md](docs/decisions.md).
