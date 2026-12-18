import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const ROOT = join(import.meta.dirname, '..');
const SKIP_DIRS = new Set(['node_modules', '.git', 'fonts', 'cdk.out', 'shots', 'dist']);
const CODE = /\.(js|jsx|ts|tsx|mjs|cjs|json|html|sh|yml)$|^Dockerfile/;
const ALLOWED = new Set(['aws/src/templates/wedding.js', 'test/naming.test.js']);
const REGISTRY = { file: 'aws/src/templates/index.js', token: "./wedding.js'" };
const PROSE = new Set(['wedding', 'weddings', 'wedding’s', "wedding's"]);
const TOKEN = /[\w$#/.\-]*wedding[\w$#/.\-:’']*/gi;
const OLD_KEY = /['"`]W#|\/api\/w\/|\/w\/\$\{|['"`]\/w\/['"`]|\\\/w\\\//;

function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap(f => {
    if (SKIP_DIRS.has(f.name)) return [];
    const path = join(dir, f.name);
    return f.isDirectory() ? walk(path) : [relative(ROOT, path).split(sep).join('/')];
  });
}

const codeFiles = () => walk(ROOT).filter(f => CODE.test(f.split('/').pop()) && !/package-lock\.json$/.test(f));

function namingProblems(file, text) {
  const out = [];
  text.split('\n').forEach((line, i) => {
    for (const token of line.match(TOKEN) || []) if (!(file === REGISTRY.file && token === REGISTRY.token) && !PROSE.has(token.replace(/[.:]+$/, '').toLowerCase()) || (/:$/.test(token) && /\.(js|json)$/.test(file))) out.push(`${file}:${i + 1} ${token}`);
    if (OLD_KEY.test(line)) out.push(`${file}:${i + 1} old W# key or /w/ route`);
  });
  return out;
}

test('the naming check catches wedding identifiers, keys and routes but lets plain words through', () => {
  for (const bad of ['const weddingId = 1;', "act('wedding.save')", 'import x from "../src/wedding.js";', "const pk = id => 'W#' + id;", "fetch('/api/w/' + id)", 'return { wedding: meta };', 'v.wedding.lang', 'makeWedding()', 'location.href = `/w/${id}`;', String.raw`/^\/w\/[a-z]/.test(path)`]) assert.notDeepEqual(namingProblems('x.js', bad), [], bad);
  for (const ok of ["'It’s the day before the wedding. Which train?'", 'Indian weddings come first', "the wedding's venue", 'const eventId = 1;']) assert.deepEqual(namingProblems('x.js', ok), [], ok);
});

test('no wedding in any identifier, key, route or file name outside the wedding template', () => {
  const files = codeFiles(), problems = [];
  for (const f of files) {
    if (ALLOWED.has(f)) continue;
    if (/wedding/i.test(f)) problems.push(`${f} file name`);
    problems.push(...namingProblems(f, readFileSync(join(ROOT, f), 'utf8')));
  }
  assert.ok(files.length > 40, 'the check found too few files to be looking in the right place');
  assert.deepEqual(problems, []);
});
