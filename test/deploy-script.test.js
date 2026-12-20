import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const rootDeploy = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).scripts.deploy;
const printArgs = 'console.log(JSON.stringify(process.argv.slice(2)));\n';

function argsReachingInfra(flags) {
  const dir = mkdtempSync(join(tmpdir(), 'deploy-flags-'));
  try {
    mkdirSync(join(dir, 'aws', 'infra'), { recursive: true });
    writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'root', private: true, scripts: { deploy: rootDeploy } }));
    writeFileSync(join(dir, 'aws', 'infra', 'package.json'), JSON.stringify({ name: 'infra', private: true, scripts: { deploy: 'node deploy.js' } }));
    writeFileSync(join(dir, 'aws', 'infra', 'deploy.js'), printArgs);
    const out = execFileSync('npm', ['run', '--silent', 'deploy', '--', ...flags], { cwd: dir, encoding: 'utf8' });
    return JSON.parse(out.trim().split('\n').at(-1));
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

test('flags given to the root deploy reach the infra deploy script unchanged', () => {
  assert.deepEqual(argsReachingInfra(['-c', 'cdn=false', '--voice']), ['-c', 'cdn=false', '--voice']);
});

test('a plain root deploy passes no flags', () => {
  assert.deepEqual(argsReachingInfra([]), []);
});
