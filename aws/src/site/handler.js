import { S3Client, GetObjectCommand, ListObjectsV2Command } from '@aws-sdk/client-s3';
import { pageFor } from '../../infra/edge/route.js';

export const LIST_FOR_MS = 60000, LIVE_META = 'nimantran-live';
const HIDDEN = /\/[._][^/]*$/, NOT_FOUND_PAGE = '/404.html';

const decode = path => { try { return decodeURIComponent(path); } catch { return null; } };
const escapeAttribute = text => String(text).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
export const withLiveUrl = (html, liveUrl) => liveUrl ? html.replace('</head>', `<meta name="${LIVE_META}" content="${escapeAttribute(liveUrl)}"></head>`) : html;

export function siteServer({ s3 = new S3Client({}), bucket = process.env.SITE_BUCKET, headers = JSON.parse(process.env.PAGE_HEADERS || '{}'), liveUrl = process.env.LIVE_URL, now = Date.now } = {}) {
  let files = [], listedAt = -Infinity;

  async function list() {
    if (now() - listedAt < LIST_FOR_MS) return files;
    const keys = []; let ContinuationToken;
    do {
      const page = await s3.send(new ListObjectsV2Command({ Bucket: bucket, ContinuationToken }));
      keys.push(...(page.Contents ?? []).map(o => '/' + o.Key));
      ContinuationToken = page.NextContinuationToken;
    } while (ContinuationToken);
    files = keys.filter(k => !HIDDEN.test(k)); listedAt = now();
    return files;
  }

  async function send(file, statusCode) {
    const object = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: file.slice(1) }));
    const type = object.ContentType ?? 'application/octet-stream', bytes = Buffer.from(await object.Body.transformToByteArray());
    const body = type.startsWith('text/html') ? Buffer.from(withLiveUrl(bytes.toString('utf8'), liveUrl)) : bytes;
    const cache = statusCode === 200 ? object.CacheControl ?? 'no-cache' : 'no-store';
    return { statusCode, headers: { ...headers, 'content-type': type, 'cache-control': cache }, body: body.toString('base64'), isBase64Encoded: true };
  }

  return async function handler(event) {
    const path = decode(event.rawPath ?? '/'), known = await list(), file = path && pageFor(path, known);
    return file ? send(file, 200) : send(NOT_FOUND_PAGE, 404);
  };
}

let server;
export const handler = event => (server ??= siteServer())(event);
