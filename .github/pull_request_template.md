## Task

R?? · lane: ?? · task file: `tasks/R??-*.md`

## What changed

<!-- What a host, guest or other lane will notice. Not a list of files. -->

## How it was tested

<!-- Paste the "==== result" block of `npm run check`. List the tests you added. -->

## Done when

<!-- The task's "Done when" line, and the evidence: a test name, or what you ran on real AWS, what you saw, and the date. -->

## AWS used

<!-- Each AWS service this change uses, what it does here, and one line on why it was the right choice. This goes into the writeup. Where it shows in the demo video. -->

## AI tools

<!-- The tool and model that wrote this, e.g. "Claude Code (Claude Opus 5.5)". Listed in the writeup. -->

## Outside my lane

<!-- Files you changed that another lane owns, and why. "None" if none. -->

## Contracts, cost and permissions

<!-- New routes, keys, events, env names (and where they are documented). New AWS resources, IAM actions, and their cost idle and per use. "None" if none. -->

## Questions

<!-- Anything a person must decide. Put [blocked] in the title if you can't go on without an answer. -->

## Checklist

- [ ] `npm run check` passes, every suite, nothing skipped
- [ ] Tests cover the change and fail without it
- [ ] No comments added
- [ ] No `wedding`-only names in new identifiers, keys or routes
- [ ] PRD rules hold: no automatic booking action, numbers sourced, no guest data to other guests or logs, simulated data labelled
- [ ] Hackathon rules hold (`docs/rules.md`): AWS does the real work, no secrets or real personal data, third-party code credited, no history rewritten
- [ ] Title starts with `[Rxx]` and comments on this PR are answered
