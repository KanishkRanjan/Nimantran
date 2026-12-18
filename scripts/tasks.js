import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname, basename } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const PR_FIELDS = 'number,title,headRefName,isDraft,state,author,updatedAt,url,files,comments';
const PR_LIMIT = '500';
const SLUG_MAX = 40;
const AREA_DEPTH = 3;
const folderOf = path => path.split('/').slice(0, -1).slice(0, AREA_DEPTH).join('/') || path;
const TASK_ID = /R\d{2}[a-z]?/gi;

export function parseTask(text, file = '') {
  const head = text.match(/^---\n([\s\S]*?)\n---/);
  if (!head) throw new Error(`${file}: no front matter`);
  const meta = {};
  for (const line of head[1].split('\n')) {
    const at = line.indexOf(':');
    if (at > 0) meta[line.slice(0, at).trim()] = line.slice(at + 1).trim();
  }
  return {
    id: meta.id, title: meta.title, priority: meta.priority, lane: meta.lane, owner: meta.owner,
    dependsOn: (meta['depends on'] ?? '').match(TASK_ID)?.map(normalId) ?? [], file,
  };
}

export function readTasks(dir) {
  return readdirSync(dir).filter(f => /^R\d{2}[a-z]?-.*\.md$/i.test(f)).sort()
    .map(f => parseTask(readFileSync(join(dir, f), 'utf8'), `tasks/${f}`));
}

const normalId = id => id[0].toUpperCase() + id.slice(1).toLowerCase();

export function taskIdOf(pr) {
  const fromTitle = pr.title?.match(/^\[(R\d{2}[a-z]?)\]/i);
  if (fromTitle) return normalId(fromTitle[1]);
  const fromBranch = pr.headRefName?.match(/\/(r\d{2}[a-z]?)-/i);
  return fromBranch ? normalId(fromBranch[1]) : null;
}

export function stateOf(pr) {
  if (pr.state === 'MERGED') return 'done';
  if (pr.state !== 'OPEN') return null;
  if (/\[blocked\]/i.test(pr.title)) return 'blocked';
  return pr.isDraft ? 'in-progress' : 'in-review';
}

const openClaims = (prs, id) => prs.filter(p => p.state === 'OPEN' && taskIdOf(p) === id).sort((a, b) => a.number - b.number);

export const claimWinner = (prs, id) => openClaims(prs, id)[0] ?? null;

export function areas(files = []) {
  return [...new Set(files.map(f => folderOf(f.path ?? f)))].sort();
}

export function board(tasks, prs) {
  const merged = new Set(prs.filter(p => p.state === 'MERGED').map(taskIdOf).filter(Boolean));
  const rows = tasks.map(task => {
    const [claim, ...duplicates] = openClaims(prs, task.id);
    const row = { ...task, duplicates: duplicates.map(p => p.number) };
    if (claim) {
      return { ...row, state: stateOf(claim), pr: claim.number, author: claim.author?.login ?? '', branch: claim.headRefName,
        updatedAt: claim.updatedAt, areas: areas(claim.files), files: (claim.files ?? []).map(f => f.path), comments: claim.comments?.length ?? 0 };
    }
    if (merged.has(task.id)) return { ...row, state: 'done' };
    return { ...row, state: 'todo' };
  });
  const done = new Set(rows.filter(r => r.state === 'done').map(r => r.id));
  return rows.map(r => r.state === 'todo' ? { ...r, waitingOn: r.dependsOn.filter(d => !done.has(d)) } : r);
}

export function age(iso, now = Date.now()) {
  if (!iso) return '';
  const minutes = Math.max(0, Math.round((now - Date.parse(iso)) / 60000));
  if (minutes < 60) return `${minutes}m`;
  if (minutes < 60 * 48) return `${Math.round(minutes / 60)}h`;
  return `${Math.round(minutes / 1440)}d`;
}

function table(rows) {
  const widths = rows[0].map((_, i) => Math.max(...rows.map(r => String(r[i]).length)));
  return rows.map(r => r.map((c, i) => String(c).padEnd(widths[i])).join('  ').trimEnd()).join('\n');
}

export function renderBoard(rows, { now = Date.now(), showFiles = false } = {}) {
  const head = ['task', 'pri', 'lane', 'state', 'pr', 'who', 'updated', 'talk', 'working in'];
  const body = rows.map(r => [
    r.id, r.priority ?? '', r.lane ?? '', r.state === 'todo' && r.waitingOn.length ? `waits ${r.waitingOn.join(',')}` : r.state,
    r.pr ? `#${r.pr}` : '', r.author ?? '', age(r.updatedAt, now), r.comments ? `${r.comments}` : '', (r.areas ?? []).join(' '),
  ]);
  const lines = [table([head, ...body])];
  if (showFiles) {
    for (const r of rows.filter(x => x.files?.length)) lines.push('', `${r.id} #${r.pr} ${r.branch}`, ...r.files.map(f => `  ${f}`));
  }
  const free = rows.filter(r => r.state === 'todo');
  lines.push('', `free, nothing to wait for: ${free.filter(r => !r.waitingOn.length).map(r => r.id).join(' ') || 'none'}`);
  lines.push(`free, builds on unmerged work: ${free.filter(r => r.waitingOn.length).map(r => r.id).join(' ') || 'none'}`);
  for (const r of rows.filter(x => x.duplicates.length)) {
    lines.push(`two claims on ${r.id}: #${r.pr} keeps it, close ${r.duplicates.map(n => `#${n}`).join(' ')}`);
  }
  return lines.join('\n');
}

export function touching(path, prs) {
  const prefix = path.replace(/\/$/, '');
  return prs.filter(p => p.state === 'OPEN')
    .map(p => ({ number: p.number, id: taskIdOf(p), branch: p.headRefName, author: p.author?.login ?? '',
      paths: (p.files ?? []).map(f => f.path).filter(f => f === prefix || f.startsWith(`${prefix}/`)) }))
    .filter(p => p.paths.length);
}

export function overlaps(files, prs, ownBranch) {
  const mine = new Set(files);
  return prs.filter(p => p.state === 'OPEN' && p.headRefName !== ownBranch)
    .map(p => ({ number: p.number, id: taskIdOf(p), branch: p.headRefName, author: p.author?.login ?? '',
      paths: (p.files ?? []).map(f => f.path).filter(f => mine.has(f)) }))
    .filter(p => p.paths.length);
}

export function slugify(text) {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, SLUG_MAX).replace(/-$/, '');
}

export const branchName = (task, slug) => `${task.lane}/${task.id.toLowerCase()}-${slugify(slug)}`;

export function worktreePath(commonDir, task) {
  const root = dirname(commonDir);
  return join(dirname(root), `${basename(root)}-${task.id.toLowerCase()}`);
}

export function claimBody(template, task) {
  return template.replace(/R\?\? · lane: \?\? · task file: `tasks\/R\?\?-\*\.md`/, `${task.id} · lane: ${task.lane} · task file: \`${task.file}\``);
}

export const listPrs = run => JSON.parse(run('gh', ['pr', 'list', '--state', 'all', '--limit', PR_LIMIT, '--json', PR_FIELDS]));

export function checkClaimable(task, rows) {
  const row = rows.find(r => r.id === task.id);
  if (row.pr) return `${task.id} is taken: #${row.pr} on ${row.branch} by ${row.author}. Talk to that agent with: gh pr comment ${row.pr} --body "..."`;
  if (row.state === 'done') return `${task.id} is already merged. Split new work into ${task.id}a, ${task.id}b task files.`;
  return null;
}

export function claim({ id, slug, tasks, run, commonDir, template }) {
  const task = tasks.find(t => t.id === normalId(id));
  if (!task) throw new Error(`no task ${id} in tasks/`);
  const rows = board(tasks, listPrs(run));
  const refusal = checkClaimable(task, rows);
  if (refusal) throw new Error(refusal);
  const { waitingOn } = rows.find(r => r.id === task.id);
  const branch = branchName(task, slug || task.title);
  const dir = worktreePath(commonDir, task);
  run('git', ['fetch', 'origin']);
  run('git', ['worktree', 'add', dir, '-b', branch, 'origin/main']);
  run('git', ['-C', dir, 'commit', '--allow-empty', '-m', `Claim ${task.id}: ${task.title}`]);
  run('git', ['-C', dir, 'push', '-u', 'origin', branch]);
  run('gh', ['pr', 'create', '--draft', '--head', branch, '--base', 'main', '--title', `[${task.id}] ${task.title}`, '--body', claimBody(template, task)], { cwd: dir });
  const prs = listPrs(run);
  const mine = prs.find(p => p.state === 'OPEN' && p.headRefName === branch);
  const winner = claimWinner(prs, task.id);
  if (mine && winner && winner.number !== mine.number) {
    run('gh', ['pr', 'close', String(mine.number), '--delete-branch', '--comment', `Closed: #${winner.number} claimed ${task.id} first.`]);
    run('git', ['worktree', 'remove', '--force', dir]);
    run('git', ['branch', '-D', branch]);
    throw new Error(`${task.id} was claimed at the same moment by #${winner.number}. Your PR #${mine.number} was closed; pick another task.`);
  }
  return { task, branch, dir, pr: mine?.number, url: mine?.url, waitingOn };
}

const shell = (cmd, args, { cwd } = {}) => execFileSync(cmd, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

const USAGE = `npm run tasks [-- --files]       who works on what, and which files
npm run claim -- R05 [slug]       claim a task: worktree, branch, draft PR
npm run who -- <path>             open PRs touching a file or folder
npm run overlap                   open PRs touching the files this branch changed`;

function main([command = 'board', ...args]) {
  const root = shell('git', ['rev-parse', '--show-toplevel']).trim();
  const tasks = readTasks(join(root, 'tasks'));
  if (command === 'board') return renderBoard(board(tasks, listPrs(shell)), { showFiles: args.includes('--files') });
  if (command === 'claim') {
    const [id, ...slug] = args;
    if (!id) return USAGE;
    const commonDir = shell('git', ['rev-parse', '--path-format=absolute', '--git-common-dir']).trim();
    const template = readFileSync(join(root, '.github/pull_request_template.md'), 'utf8');
    const done = claim({ id, slug: slug.join(' '), tasks, run: shell, commonDir, template });
    const note = done.waitingOn.length ? `\nit builds on ${done.waitingOn.join(', ')}, not merged yet: read those PRs before you start` : '';
    return `claimed ${done.task.id}: ${done.url}\nwork in ${done.dir} on ${done.branch}${note}`;
  }
  if (command === 'who') {
    if (!args[0]) return USAGE;
    const hits = touching(args[0], listPrs(shell));
    return hits.length ? hits.map(h => `#${h.number} ${h.id ?? ''} ${h.branch} (${h.author})\n${h.paths.map(p => `  ${p}`).join('\n')}`).join('\n') : `no open PR touches ${args[0]}`;
  }
  if (command === 'overlap') {
    shell('git', ['fetch', 'origin']);
    const branch = shell('git', ['rev-parse', '--abbrev-ref', 'HEAD']).trim();
    const files = shell('git', ['diff', '--name-only', 'origin/main...HEAD']).split('\n').filter(Boolean);
    const hits = overlaps(files, listPrs(shell), branch);
    return hits.length ? hits.map(h => `#${h.number} ${h.id ?? ''} ${h.branch} (${h.author}) also changes:\n${h.paths.map(p => `  ${p}`).join('\n')}`).join('\n') : 'no other open PR changes your files';
  }
  return USAGE;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    console.log(main(process.argv.slice(2)));
  } catch (error) {
    console.error(error.stderr?.toString().trim() || error.message);
    process.exit(1);
  }
}
