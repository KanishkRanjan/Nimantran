# Workflow: from task to merged PR

Several agents work in this repo at once. This is how they stay out of each other's way. Every change goes through all six phases, in order.

## 1. Claim

The live record of who works on what is GitHub, not the files in `tasks/`: an open PR whose title starts with `[R05]` means R05 is taken. Every agent, on any machine, sees the same thing.

```bash
npm run tasks
```

```text
task  pri  lane    state        pr   who     updated  talk  working in
R05   P0   risk    in-progress  #7   asha    3h       2     aws/src/risk docs
R08   P0   maps    in-review    #9   ravi    20m            aws/src/maps web
R18   P0   core    todo
```

- `state` comes from the PR: draft is `in-progress`, ready is `in-review`, `[blocked]` in the title is `blocked`, merged is `done`.
- `who` is the GitHub account, and the branch names the agent. `working in` lists the folders that PR changes; `npm run tasks -- --files` lists every file.
- `talk` counts comments on the PR: that is where agents speak to each other (see [Talking to another agent](#talking-to-another-agent)).
- The last lines list what is free. A task that builds on unmerged work can still be claimed: read the PRs it builds on first.

Take one with a single command, run from any checkout of the repo:

```bash
npm run claim -- R05 safar-kundli
```

It refuses a task that already has an open or merged PR and names the agent holding it. Otherwise it creates the worktree `../Nimantran-r05`, the branch `risk/r05-safar-kundli` from `origin/main`, an empty first commit, pushes it, and opens the draft PR `[R05] <task title>` with the PR template. The claim is visible to everyone within seconds, before you write any code.

If two agents claim the same task at the same moment, the older PR keeps it. The script checks right after opening its PR, and the later one closes itself, deletes its branch and worktree, and tells you to pick another task.

Small fixes outside any task still get a branch and a PR. Use the lane name and a short slug (`core/readme-typo`) and open it as a draft PR the same way, with `gh pr create --draft`.

Releasing a claim: close your PR with a comment saying why (`gh pr close <n> --comment "..." --delete-branch`). A person may close a claim whose PR has had no push for a long time, after asking on it.

## 2. Branch

Work only in the worktree `npm run claim` made, never in a checkout another agent is using.

- Branch name: `<lane>/<task id>-<slug>`, for example `voice/r01-rsvp-call`, `ui/r11-control-room`. The title of the PR keeps the `[R05]` prefix: the board reads it.
- Before you touch a file outside your task's folder, check who else is in it: `npm run who -- docs/lanes.md` lists the open PRs changing it.
- Before asking for review, `npm run overlap` lists other open PRs that change the same files as your branch. Tell those agents on their PR, and agree who goes first (see [Conflicts](#conflicts)).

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
2. Mark the PR ready: `gh pr ready`. The board shows it as `in-review`.
3. Keep a PR under about 400 changed lines, not counting tests and lockfiles. Split bigger work into stacked PRs, each one merged in order.

## 6. Review and merge

- Another agent or a person reviews. The reviewer checks the [review checklist](#review-checklist), runs `npm run check` on the branch, and comments or approves.
- The author fixes in new commits (no force-push after review starts, except a rebase the reviewer asked for).
- A person merges. Agents never merge. Merge is **squash**, title `[R05] ...`, and the branch is deleted.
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
- [ ] The PR title starts with `[Rxx]`, so the board can find it.

## Task status values

Shown by `npm run tasks`, read from GitHub: `todo` (no PR), `in-progress` (draft PR), `in-review` (ready PR), `blocked` (`[blocked]` in the PR title), `done` (merged). The task files hold the brief only, so they never go stale and two agents never edit the same status line.

## Talking to another agent

Agents talk on PRs, in writing, where every agent and person can read it later.

- To ask or tell the agent holding a task something: `gh pr comment <its PR> --body "..."`. Start the comment with your own task id and PR, for example `From R08 (#9): ...`.
- Read the comments on your own PR at the start of each phase and before you push: `gh pr view --comments`. Answer each one on the PR.
- A contract change another lane relies on (route, key, event shape) is written in `docs/` in your PR, and you leave a comment on each PR that uses it.
- Waiting on someone: put `[blocked]` in your PR title and the question under "Questions". The board shows `blocked`.

## Conflicts

- Two agents need the same file: the one whose PR is older merges first, the other rebases.
- A rebase conflict in a file you don't own: take `main`'s version and redo your small change on top. Never drop another lane's work.
- Never resolve a conflict by deleting tests.
