// The AWS version on your computer: npm run db, then npm run dev, then http://localhost:4331
import { createServer } from 'node:http'; import { readFile } from 'node:fs/promises'; import { extname, join, normalize } from 'node:path'; import { fileURLToPath } from 'node:url';
import { CreateTableCommand, UpdateTimeToLiveCommand, waitUntilTableExists } from '@aws-sdk/client-dynamodb';

process.env.DDB_ENDPOINT ||= 'http://localhost:8101';
const { ddb, TABLE } = await import('./store.js'), { handler } = await import('./api.js');
const WEB = fileURLToPath(new URL('../../web/', import.meta.url)), PAGES = { '/': 'index.html', '/new': 'new.html', '/privacy': 'privacy.html' };
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.png': 'image/png', '.mp3': 'audio/mpeg' };

export async function ensureTable() {
  const key = (AttributeName, KeyType) => ({ AttributeName, KeyType }), str = AttributeName => ({ AttributeName, AttributeType: 'S' });
  try { await ddb.send(new CreateTableCommand({ TableName: TABLE, BillingMode: 'PAY_PER_REQUEST', KeySchema: [key('pk', 'HASH'), key('sk', 'RANGE')], AttributeDefinitions: [str('pk'), str('sk')], StreamSpecification: { StreamEnabled: true, StreamViewType: 'NEW_IMAGE' } })); }
  catch (e) { if (e.name === 'ResourceInUseException') return; throw e; }
  await waitUntilTableExists({ client: ddb, minDelay: 1, maxWaitTime: 20 }, { TableName: TABLE });
  await ddb.send(new UpdateTimeToLiveCommand({ TableName: TABLE, TimeToLiveSpecification: { Enabled: true, AttributeName: 'ttl' } }));
}

// Only the guest page talks and plays voice notes, so only it may use the microphone and load audio.
export function pageHeaders(guest) {
  const audio = process.env.AUDIO_BUCKET ? ` https://${process.env.AUDIO_BUCKET}.s3.${process.env.AWS_REGION || 'ap-southeast-2'}.amazonaws.com` : '';
  return {
    'content-security-policy': `default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; manifest-src 'self';${guest ? ` media-src 'self' blob:${audio};` : ''} base-uri 'none'; form-action 'self'; frame-ancestors 'none'`,
    'referrer-policy': 'strict-origin', 'x-content-type-options': 'nosniff', 'x-robots-tag': 'noindex', 'permissions-policy': `camera=(), microphone=(${guest ? 'self' : ''}), geolocation=()`
  };
}

async function page(path) {
  const guest = /^\/g\/[a-z2-9]{12}\/?$/.test(path), name = guest ? 'guest.html' : /^\/e\/[a-z2-9]{12}\/?$/.test(path) ? 'host.html' : PAGES[path] || normalize(path).replace(/^\/+/, '');
  const send = async (file, status) => ({ status, headers: { ...pageHeaders(guest), 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache' }, body: await readFile(join(WEB, file)) });
  try { if (!TYPES[extname(name)]) throw 0; return await send(name, 200); } catch { return send('404.html', 404); }
}

const HELPLINE = /^\/api\/[eg]\/[a-z2-9]{12}\/helpline$/;
async function api(req, url) {
  const chunks = []; for await (const c of req) chunks.push(c);
  const r = await (HELPLINE.test(url.pathname) ? (await import('./helpline/handler.js')).handler : handler)({ version: '2.0', rawPath: url.pathname, rawQueryString: url.search.slice(1), headers: req.headers, body: Buffer.concat(chunks).toString('base64'), isBase64Encoded: true, requestContext: { requestId: 'local', http: { method: req.method, path: url.pathname, sourceIp: req.socket.remoteAddress } } });
  return { status: r.statusCode, headers: r.headers, body: r.body };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await ensureTable(); const port = Number(process.env.PORT) || 4331;
  createServer(async (req, res) => {
    let r; try { const url = new URL(req.url, 'http://localhost'); r = await (url.pathname.startsWith('/api/') ? api(req, url) : page(decodeURIComponent(url.pathname))); } catch (e) { console.error(e?.name); r = { status: 400, headers: {}, body: 'Bad request' }; }
    res.writeHead(r.status, r.headers).end(req.method === 'HEAD' ? undefined : r.body);
  }).listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}`));
}
