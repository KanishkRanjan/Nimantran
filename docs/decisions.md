# Decisions

Newest first. One entry per decision: what, why, and what it rules out. Add an entry in the PR that makes the decision.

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
