# Testing

Rule: everything is tested, every suite runs, and nothing in a test touches real AWS, the network or a real model.

## Run everything

```bash
npm run check
```

From the repo root. It installs what's missing, starts DynamoDB Local in Docker if nothing is on port 8101, runs all four suites, checks that the branch adds no comments, and stops the database it started. Docker must be running. CI runs the same script on every PR.

## The suites

| Suite | Command | Covers | Needs |
| --- | --- | --- | --- |
| root | `npm test` | `src/wedding.js` rules, `web/plan.js`, `web/fog.js`, the task board in `scripts/tasks.js` (with a fake `gh` and `git`), the browser live client `web/live.js` | nothing |
| app | `cd app && npm test` | the React screens in `app/` (Vitest, jsdom, Testing Library). `check.sh` also runs `npm run build` there | nothing |
| aws | `cd aws && npm run db && npm test` | store, API, outreach flow, chaos runs, UI wiring, live connections and who hears what (`test/ui/live.test.js`) | Docker (DynamoDB Local on 8101) |
| infra | `cd aws/infra && npm test` | CDK stack: every resource, permission and alarm | `npm ci` in the root and in `aws/` first: CDK bundles the Lambda code with the root's esbuild and `aws/`'s packages |
| voice | `cd aws/voice && npm test` | voice server, call rules, tools, tickets | nothing |
| smoke | `npm run smoke -- <url>` | the whole guest journey on a running site | a running site (local or deployed) |
| flow, real engines | `FLOW_LOCAL=1 node --test test/flow/local.test.js` in `aws/` | Step Functions Local + DynamoDB Local | Docker, see `aws/src/flow/README.md` |

New lanes put tests in `aws/test/<lane>/*.test.js`; the `aws` suite picks them up with no config change.

## How to write a test here

- `node:test` and `node:assert/strict`. No other test framework.
- Fix the clock. Pass `now` in, as `Book` and `store.js` already allow, never read `Date.now()` in the code under test without a way to replace it.
- Replace every outside service through injection. Follow what exists:
  - `aws/src/api.js` exports `deps`, which tests overwrite.
  - `aws/src/flow/state.js` exports `io` (`ddb`, `sfn`, `now`, `sleep`); `aws/test/flow/fakes.js` holds fakes.
  - `aws/voice/test/fakes.js` holds a scripted model and a local HTTP/2 server.
  - New Bedrock, Location, Scheduler, Data Automation or messaging clients: export them on an `io` object in your module and fake them in `aws/test/<lane>/fakes.js`.
- DynamoDB is the exception: test against DynamoDB Local, not a fake. `aws/test/core/setup.js` gives each file its own table.
- Fixtures are fictional: made-up names, `98765 43210`-style numbers, flight numbers like `ZZ101`. Never real people.
- Name a test by the behaviour a person would notice: `a guest confirms once, and only the plan they saw`.
- One behaviour per test. Keep files under about 300 lines; split by behaviour.

## What every change must test

| Change | Must have |
| --- | --- |
| A rule or a calculation | Unit tests for the normal case, each edge, and each refusal |
| An API route | Status, body and error message, for host and guest callers, including the wrong caller |
| A Lambda or queue consumer | Runs twice safely; a failure in the middle leaves nothing half-done |
| A Step Functions definition | The `aws` flow tests drive it; nobody ends in a non-final state |
| An AWS resource | An assertion in `aws/infra/test/<lane>.test.js` for the resource and its exact IAM actions |
| A model prompt or tool | The server-side rule that limits it, tested with a scripted model that tries to break it |
| A risk score or a number on screen | The source or the formula, tested with known inputs |
| A screen | The data it shows comes from a tested function; the page itself gets a manual check in the PR |
| Privacy rules | A test that one guest's request can't read another guest's data |

## Acceptance ("Done when")

Each task file has a "Done when" line from the PRD. Before the PR leaves draft:

1. Automate it where you can, as a test named after it.
2. If it needs real AWS (a real Nova Sonic call, Data Automation on a real card, a real geofence), deploy (see [infra.md](infra.md)), run it, and write in the PR what you ran, what you saw, and the date.
3. Before the demo is recorded, every P0 "Done when" is run again on the deployed stack. The list is in `tasks/README.md`.
