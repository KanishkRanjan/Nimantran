# Workflow: from task to merged PR

Several agents work in this repo at once. This is how they stay out of each other's way. Every change goes through all six phases, in order.

## 1. Claim

1. Pick a task in `tasks/` whose `status` is `todo` and whose `depends on` tasks are merged.
2. Check nobody has it: `gh pr list --state open --search "R05"`. An open PR, draft or not, means it's taken.
3. Small fixes outside any task still get a branch and a PR. Use the lane name and a short slug.

## 2. Branch

Work in your own worktree, never in a checkout another agent is using.

```bash
git fetch origin
git worktree add ../Nimantran-r05 -b risk/r05-safar-kundli origin/main
```

- Branch name: `<lane>/<task id>-<slug>`, for example `voice/r01-rsvp-call`, `ui/r11-control-room`.
- Push and open a **draft** PR as soon as you have a first commit. The draft PR is your claim.

```bash
git push -u origin risk/r05-safar-kundli
gh pr create --draft --title "[R05] Safar Kundli: score each leg" --body-file .github/pull_request_template.md
```

- In the same PR, set the task file's `status: in-progress` and `pr:` to the PR number.

## 3. Build

- Stay in your lane's paths ([lanes.md](lanes.md)). No comments in code.
- Commit small and often. Message: imperative, under 72 characters, says what changes for the user or the system (`Score weather risk per journey leg`). Body only if the why isn't obvious.
- A contract another lane will use goes into `docs/` or the lane README first, in this PR.
- Rebase on `origin/main` at least twice a day, and always before asking for review: `git fetch origin && git rebase origin/main`.

## 4. Test

- Write the tests with the code, not after. A bug fix starts with a failing test.
- Run `npm run check` from the root of your worktree. Every suite must pass, none skipped.
- For the task's "Done when": an automated test where possible. If it needs real AWS or a real call, run it against a deployed stack and write down what you did and what you saw in the PR.
- Details: [testing.md](testing.md).

## 5. PR

When `npm run check` is green and the branch is rebased:

1. Fill in every section of the PR template: what changed, how it was tested (paste the summary lines of `npm run check`), the "Done when" evidence, anything outside your lane, cost or IAM changes, questions.
2. Set the task file's `status: in-review`.
3. Mark the PR ready: `gh pr ready`.
4. Keep a PR under about 400 changed lines, not counting tests and lockfiles. Split bigger work into stacked PRs, each one merged in order.

## 6. Review and merge

- Another agent or a person reviews. The reviewer checks the [review checklist](#review-checklist), runs `npm run check` on the branch, and comments or approves.
- The author fixes in new commits (no force-push after review starts, except a rebase the reviewer asked for).
- A person merges. Agents never merge. Merge is **squash**, title `[R05] ...`, and the branch is deleted.
- After merge, the task file's `status` becomes `done` (in the merged PR, or in the next PR of that lane).
- Remove your worktree: `git worktree remove ../Nimantran-r05`.

## Review checklist

- [ ] Hackathon rules hold ([rules.md](rules.md)): AWS does the real work, "AWS used" and "AI tools" are filled in, no secrets or real personal data, third-party code credited, no history rewritten.
- [ ] `npm run check` passes on the branch, every suite, nothing skipped.
- [ ] New behaviour has tests, and the tests would fail without the change.
- [ ] No comments added.
- [ ] Only the lane's paths changed, or the exceptions are listed and small.
- [ ] No `wedding`-only names in new identifiers, keys or routes.
- [ ] PRD product rules hold: no automatic booking action, every number sourced, no guest data crossing to another guest or into logs, simulated data labelled.
- [ ] New AWS resources are in CDK, least-privilege, tested in `aws/infra/test`, and the cost is stated.
- [ ] Contracts other lanes rely on are written in `docs/` or the lane README.
- [ ] The task file's status is updated.

## Task status values

`todo`, `in-progress` (draft PR open), `in-review` (PR ready), `done` (merged), `blocked` (question in the PR), `cut` (dropped for time, with the reason in the task file).

## Conflicts

- Two agents need the same file: the one whose PR is older merges first, the other rebases.
- A rebase conflict in a file you don't own: take `main`'s version and redo your small change on top. Never drop another lane's work.
- Never resolve a conflict by deleting tests.
