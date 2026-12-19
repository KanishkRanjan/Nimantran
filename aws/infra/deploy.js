// Deploys everything: npm run deploy [-- --voice] [-- -c alarmEmail=...]
// Uses whichever profile AWS_PROFILE names. The account id comes from that sign-in, never from a file.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { WEB, ROOM, ROOM_PATH, siteFiles, roomFiles } from './lib/pages.js';
import { REGION } from './lib/region.js';
import { retrying } from './lib/retry.js';

const here = import.meta.dirname, args = process.argv.slice(2), voice = args.includes('--voice'), extra = args.filter(a => a !== '--voice');
const env = { ...process.env, AWS_REGION: REGION, AWS_DEFAULT_REGION: REGION, AWS_PAGER: '' };
const run = (cmd, a) => execFileSync(cmd, a, { cwd: here, env, stdio: 'inherit' });
const upload = retrying(run);
const ask = (...a) => execFileSync('aws', [...a, '--output', 'text'], { env, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();

let account; try { account = ask('sts', 'get-caller-identity', '--query', 'Account'); } catch { console.error('Not signed in to AWS. Run: aws sso login --profile <name>, then export AWS_PROFILE=<name>'); process.exit(1); }
console.log(`Deploying to account ending ${account.slice(-4)}, ${REGION}, voice ${voice ? 'ON (costs money until you turn it off)' : 'off'}`);

const siteHost = () => { try { return ask('cloudformation', 'describe-stacks', '--stack-name', 'Nimantran', '--query', "Stacks[0].Outputs[?OutputKey=='SiteUrl'].OutputValue | [0]").match(/^https:\/\/([a-z0-9.-]+)$/)?.[1]; } catch { } };
const deploy = host => run('npx', ['--no-install', 'cdk', 'deploy', 'Nimantran', '--outputs-file', 'outputs.json', '-c', `voice=${voice}`, ...(host ? ['-c', 'siteHost=' + host] : []), ...extra]);
const app = join(ROOM, '..'); if (!existsSync(join(app, 'node_modules'))) execFileSync('npm', ['ci'], { cwd: app, env, stdio: 'inherit' });
execFileSync('npm', ['run', 'build'], { cwd: app, env, stdio: 'inherit' });
const before = siteHost(); deploy(before);
// The security headers name the site's own address for live calls, and that address exists only after the first deploy.
if (voice && !before) deploy(siteHost());

const out = JSON.parse(readFileSync(join(here, 'outputs.json'), 'utf8')).Nimantran, bucket = 's3://' + out.SiteBucket;
// Pages: CloudFront keeps them for a day and we clear it below; browsers check for a new version every time. Fonts never change.
const PAGE = 'public, max-age=0, s-maxage=86400, must-revalidate', TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8' };
const IMMUTABLE = 'public, max-age=31536000, immutable', odd = [...siteFiles(), ...roomFiles()].filter(f => !TYPES[extname(f)]); if (odd.length) throw new Error('Add a content type in deploy.js for: ' + odd.join(', '));
for (const type of new Set(siteFiles().map(f => extname(f)))) upload('aws', ['s3', 'cp', WEB, bucket, '--recursive', '--only-show-errors', '--exclude', '*', '--include', '*' + type, '--exclude', '.*', '--exclude', '*/.*', '--content-type', TYPES[type], '--cache-control', type === '.woff2' ? IMMUTABLE : PAGE]);
upload('aws', ['s3', 'sync', WEB, bucket, '--delete', '--size-only', '--only-show-errors', '--exclude', '_headers', '--exclude', '.*', '--exclude', '*/.*', '--exclude', ROOM_PATH.slice(1) + '/*']);
for (const type of new Set(roomFiles().map(f => extname(f)))) upload('aws', ['s3', 'cp', ROOM, bucket + ROOM_PATH, '--recursive', '--only-show-errors', '--exclude', '*', '--include', '*' + type, '--content-type', TYPES[type], '--cache-control', type === '.html' ? PAGE : IMMUTABLE]);
upload('aws', ['s3', 'sync', ROOM, bucket + ROOM_PATH, '--delete', '--size-only', '--only-show-errors']);
if (out.DistributionId) run('aws', ['cloudfront', 'create-invalidation', '--distribution-id', out.DistributionId, '--paths', '/*', '--query', 'Invalidation.Status', '--output', 'text']);
console.log(`\nLive: ${out.SiteUrl}\nCheck it: node test/smoke.js ${out.SiteUrl}`);
