import { test } from 'node:test'; import assert from 'node:assert/strict';
import { join, dirname } from 'node:path'; import { fileURLToPath } from 'node:url';
import { parseTask, readTasks, taskIdOf, stateOf, board, renderBoard, claimWinner, touching, overlaps, slugify, branchName, worktreePath, claimBody, claim, age, areas } from '../scripts/tasks.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const task = (id, extra = {}) => ({ id, title: `Task ${id}`, priority: 'P0', lane: 'risk', owner: 'x', dependsOn: [], file: `tasks/${id}-x.md`, ...extra });
const pr = (number, extra = {}) => ({ number, title: `[R05] Score legs`, headRefName: 'risk/r05-score', isDraft: true, state: 'OPEN', author: { login: 'asha' }, updatedAt: '2026-12-18T10:00:00Z', url: `https://example.test/pull/${number}`, files: [], comments: [], ...extra });
const TEMPLATE = '## Task\n\nR?? · lane: ?? · task file: `tasks/R??-*.md`\n\n## What changed\n';

function fakeRun(prLists) {
  const calls = []; let listed = 0;
  const run = (cmd, args, opts) => {
    calls.push([cmd, ...args].join(' ') + (opts?.cwd ? ` @${opts.cwd}` : ''));
    if (cmd === 'gh' && args[0] === 'pr' && args[1] === 'list') return JSON.stringify(prLists[Math.min(listed++, prLists.length - 1)]);
    return '';
  };
  return { run, calls };
}

test('every task file parses with an id, lane and known dependencies', () => {
  const tasks = readTasks(join(ROOT, 'tasks'));
  assert.ok(tasks.length >= 19);
  const ids = new Set(tasks.map(t => t.id));
  for (const t of tasks) {
    assert.match(t.id, /^R\d{2}[a-z]?$/); assert.ok(t.lane && t.title && t.priority, t.id);
    assert.ok(t.file.startsWith(`tasks/${t.id}-`), t.id);
    for (const d of t.dependsOn) assert.ok(ids.has(d), `${t.id} depends on unknown ${d}`);
  }
});

test('front matter gives a list of dependencies, empty for none', () => {
  const text = '---\nid: R09\ntitle: Re-plan: the group\nlane: flow\ndepends on: R04, r06\n---\n# body';
  assert.deepEqual(parseTask(text), { id: 'R09', title: 'Re-plan: the group', priority: undefined, lane: 'flow', owner: undefined, dependsOn: ['R04', 'R06'], file: '' });
  assert.deepEqual(parseTask('---\nid: R01\ndepends on: none\n---').dependsOn, []);
  assert.throws(() => parseTask('# no front matter', 'tasks/R99.md'), /R99/);
});

test('a PR names its task in the title or else the branch', () => {
  assert.equal(taskIdOf({ title: '[R05] Score', headRefName: 'x' }), 'R05');
  assert.equal(taskIdOf({ title: '[r05A] Split', headRefName: 'x' }), 'R05a');
  assert.equal(taskIdOf({ title: 'Score legs', headRefName: 'risk/r05-score' }), 'R05');
  assert.equal(taskIdOf({ title: 'Fix typo', headRefName: 'core/readme-typo' }), null);
});

test('state follows the PR: draft, ready, blocked, merged, closed', () => {
  assert.equal(stateOf(pr(1)), 'in-progress');
  assert.equal(stateOf(pr(1, { isDraft: false })), 'in-review');
  assert.equal(stateOf(pr(1, { title: '[R05] [blocked] Score' })), 'blocked');
  assert.equal(stateOf(pr(1, { state: 'MERGED' })), 'done');
  assert.equal(stateOf(pr(1, { state: 'CLOSED' })), null);
});

test('the board shows who holds each task, where they work, and what waits', () => {
  const tasks = [task('R05'), task('R06'), task('R09', { lane: 'flow', dependsOn: ['R05', 'R06'] }), task('R18', { lane: 'core' })];
  const prs = [
    pr(7, { files: [{ path: 'aws/src/risk/score.js' }, { path: 'aws/src/risk/hazards/fog.js' }, { path: 'docs/lanes.md' }], comments: [{}, {}] }),
    pr(9, { headRefName: 'risk/r05-again' }),
    pr(3, { title: '[R06] News', headRefName: 'risk/r06-news', state: 'MERGED' }),
    pr(4, { title: '[R18] Rename', headRefName: 'core/r18-rename', state: 'CLOSED' }),
  ];
  const rows = board(tasks, prs);
  const r05 = rows.find(r => r.id === 'R05');
  assert.deepEqual([r05.state, r05.pr, r05.author, r05.branch, r05.comments, r05.duplicates], ['in-progress', 7, 'asha', 'risk/r05-score', 2, [9]]);
  assert.deepEqual(r05.areas, ['aws/src/risk', 'docs']);
  assert.equal(rows.find(r => r.id === 'R06').state, 'done');
  assert.deepEqual(rows.find(r => r.id === 'R09').waitingOn, ['R05']);
  assert.equal(rows.find(r => r.id === 'R18').state, 'todo');
  const text = renderBoard(rows, { now: Date.parse('2026-12-18T13:00:00Z'), showFiles: true });
  assert.match(text, /R05 +P0 +risk +in-progress +#7 +asha +3h +2 +aws\/src\/risk docs/);
  assert.match(text, /R09 .*waits R05/);
  assert.match(text, /free, nothing to wait for: R18/);
  assert.match(text, /free, builds on unmerged work: R09/);
  assert.match(text, /two claims on R05: #7 keeps it, close #9/);
  assert.match(text, /\n  aws\/src\/risk\/hazards\/fog\.js/);
});

test('the oldest open PR wins a claim', () => {
  assert.equal(claimWinner([pr(12), pr(11), pr(10, { state: 'CLOSED' })], 'R05').number, 11);
  assert.equal(claimWinner([pr(12)], 'R06'), null);
});

test('who and overlap find open PRs touching the same files', () => {
  const prs = [
    pr(7, { files: [{ path: 'aws/src/risk/score.js' }, { path: 'docs/lanes.md' }] }),
    pr(8, { title: '[R08] Maps', headRefName: 'maps/r08-maps', files: [{ path: 'docs/lanes.md' }, { path: 'aws/src/risky.js' }] }),
    pr(2, { state: 'MERGED', files: [{ path: 'docs/lanes.md' }] }),
  ];
  assert.deepEqual(touching('aws/src/risk/', prs).map(h => [h.number, h.paths]), [[7, ['aws/src/risk/score.js']]]);
  assert.deepEqual(touching('docs/lanes.md', prs).map(h => h.number), [7, 8]);
  assert.deepEqual(overlaps(['docs/lanes.md', 'web/app.js'], prs, 'risk/r05-score').map(h => [h.number, h.id, h.paths]), [[8, 'R08', ['docs/lanes.md']]]);
});

test('names: slug, branch, worktree beside the main checkout, PR body', () => {
  assert.equal(slugify('Safar Kundli (journey risk score)'), 'safar-kundli-journey-risk-score');
  assert.equal(slugify('x'.repeat(60)).length, 40);
  assert.equal(branchName(task('R05'), 'Safar Kundli'), 'risk/r05-safar-kundli');
  assert.equal(worktreePath('/work/Nimantran/.git', task('R05')), '/work/Nimantran-r05');
  assert.equal(claimBody(TEMPLATE, task('R05')), '## Task\n\nR05 · lane: risk · task file: `tasks/R05-x.md`\n\n## What changed\n');
  assert.deepEqual(areas(['package.json', 'aws/src/risk/hazards/fog.js']), ['aws/src/risk', 'package.json']);
  assert.equal(age('2026-12-18T10:00:00Z', Date.parse('2026-12-18T10:05:00Z')), '5m');
  assert.equal(age('2026-12-15T10:00:00Z', Date.parse('2026-12-18T10:00:00Z')), '3d');
});

test('claim makes a worktree, an empty first commit, a push and a draft PR', () => {
  const mine = pr(21, { headRefName: 'risk/r05-safar-kundli' });
  const { run, calls } = fakeRun([[], [mine]]);
  const done = claim({ id: 'r05', slug: 'Safar Kundli', tasks: [task('R05')], run, commonDir: '/work/Nimantran/.git', template: TEMPLATE });
  assert.deepEqual([done.pr, done.branch, done.dir, done.waitingOn], [21, 'risk/r05-safar-kundli', '/work/Nimantran-r05', []]);
  assert.deepEqual(calls.slice(1, 5), [
    'git fetch origin',
    'git worktree add /work/Nimantran-r05 -b risk/r05-safar-kundli origin/main',
    'git -C /work/Nimantran-r05 commit --allow-empty -m Claim R05: Task R05',
    'git -C /work/Nimantran-r05 push -u origin risk/r05-safar-kundli',
  ]);
  assert.match(calls[5], /^gh pr create --draft --head risk\/r05-safar-kundli --base main --title \[R05\] Task R05 --body .*R05 · lane: risk.* @\/work\/Nimantran-r05$/s);
});

test('claim refuses a task that is open or merged, and names who has it', () => {
  const tasks = [task('R05'), task('R06')];
  assert.throws(() => claim({ id: 'R05', tasks, run: fakeRun([[pr(7)]]).run, commonDir: '/w/.git', template: '' }), /R05 is taken: #7 on risk\/r05-score by asha.*gh pr comment 7/);
  assert.throws(() => claim({ id: 'R06', tasks, run: fakeRun([[pr(3, { title: '[R06] News', state: 'MERGED' })]]).run, commonDir: '/w/.git', template: '' }), /already merged/);
  assert.throws(() => claim({ id: 'R77', tasks, run: fakeRun([[]]).run, commonDir: '/w/.git', template: '' }), /no task R77/);
});

test('claim on a task that waits on unmerged work goes ahead and says so', () => {
  const mine = pr(22, { title: '[R09] Task R09', headRefName: 'flow/r09-replan' });
  const done = claim({ id: 'R09', slug: 'replan', tasks: [task('R04'), task('R09', { lane: 'flow', dependsOn: ['R04'] })], run: fakeRun([[], [mine]]).run, commonDir: '/w/.git', template: '' });
  assert.deepEqual([done.pr, done.waitingOn], [22, ['R04']]);
});

test('two agents claiming at once: the later PR closes itself and cleans up', () => {
  const other = pr(20, { headRefName: 'risk/r05-theirs' });
  const mine = pr(21, { headRefName: 'risk/r05-safar-kundli' });
  const { run, calls } = fakeRun([[], [mine, other]]);
  assert.throws(() => claim({ id: 'R05', slug: 'safar kundli', tasks: [task('R05')], run, commonDir: '/work/Nimantran/.git', template: '' }), /claimed at the same moment by #20.*#21 was closed/);
  assert.deepEqual(calls.slice(-3), [
    'gh pr close 21 --delete-branch --comment Closed: #20 claimed R05 first.',
    'git worktree remove --force /work/Nimantran-r05',
    'git branch -D risk/r05-safar-kundli',
  ]);
});
