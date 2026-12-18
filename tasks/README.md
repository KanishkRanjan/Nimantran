# Tasks

One file per PRD requirement. The file is the brief: goal, what exists today, what to build, and the "Done when" test. Who is working on what lives on GitHub, as open PRs, and the board reads it from there:

```bash
npm run tasks
```

## How to take one

`npm run claim -- R05 <slug>` checks no open PR holds the task, makes your worktree and branch, and opens the draft PR that is your claim. The details are in [docs/workflow.md](../docs/workflow.md). If you split a task, add `R05a`, `R05b` files in the same format; the board picks them up.

Status values, read from the PR: `todo`, `in-progress`, `in-review`, `blocked`, `done`.

## Order

Lanes run in parallel. Waves follow dependencies: a task starts once the tasks it depends on are merged.

| Wave | Tasks | Why first |
| --- | --- | --- |
| 1 | R18 rename (core) · R01 (voice) · R02 (intake) · R05 (risk) · R08 (maps) · R11 live channel (ui) | Riskiest unknowns; R18 sets the names everyone uses |
| 2 | R03 · R04 · R06 · R07 · R09 · R10 | Each needs a wave-1 piece |
| 3 | R16 · R12 · R13 · R15 · R19 | P1s and the P0 that depends on R07 |
| 4 | R14 · R17 | P2, built in full like the rest |

## Before recording the demo

Every P0 "Done when" is run again on the deployed stack, and the result written in its task file:

- [ ] R01 A Hindi test call fills in the guest's record live
- [ ] R02 Three sample cards become calendar entries with confidence scores
- [ ] R03 The 27 Dec clash shows a leave-by time
- [ ] R04 Reminders in EventBridge Scheduler; a stuck waitlist triggers plan B
- [ ] R05 Demo routes ranked; every number computed or cited
- [ ] R06 Dec 2025 replay flags affected guests on day one
- [ ] R07 Four demo questions answered; an unknown one goes to a host
- [ ] R08 The lost guest reaches gate 2
- [ ] R09 A simulated cancellation re-planned end to end with host approval
- [ ] R10 "Nani ji just reached gate 2" fires; headcount goes up
- [ ] R11 Every demo event shows live without refresh
- [ ] R16 WhatsApp gives the same answer as a call
- [ ] R18 Template switch changes wording and schedule with no code change

The PRD counts these 13 as P0. Its success metrics say "all 11 P0"; R16 and R18 are the difference.
