import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const here = import.meta.dirname;
export const ROOT = join(here, '../../..'), WEB = join(ROOT, 'web'), ROOM = join(ROOT, 'app/dist'), ROOM_PATH = '/room';
export const edge = name => readFileSync(join(here, '../edge', name), 'utf8');

const filesIn = (dir, prefix = '') => readdirSync(dir, { recursive: true, withFileTypes: true })
  .filter(f => f.isFile() && !/^[._]/.test(f.name))
  .map(f => prefix + '/' + relative(dir, join(f.parentPath, f.name)).split(sep).join('/')).sort();
export const siteFiles = () => filesIn(WEB);
export const roomFiles = () => existsSync(ROOM) ? filesIn(ROOM, ROOM_PATH) : [];

// The "/*" block of web/_headers, so both versions of the site share one list of headers.
export function siteHeaders() {
  const block = readFileSync(join(WEB, '_headers'), 'utf8').split(/^(?=\/)/m).find(b => b.startsWith('/*\n'));
  return Object.fromEntries(block.split('\n').slice(1).filter(l => l.trim()).map(l => { const i = l.indexOf(':'); return [l.slice(0, i).trim().toLowerCase(), l.slice(i + 1).trim()]; }));
}

// A real 404 page with a 404 status. A distribution-wide error page would also replace the API's own JSON errors.
export function pagesCode(files = [...siteFiles(), ...roomFiles()]) {
  const headers = { ...siteHeaders(), 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' };
  const notFound = { statusCode: 404, statusDescription: 'Not Found', headers: Object.fromEntries(Object.entries(headers).map(([k, value]) => [k, { value }])), body: { encoding: 'text', data: readFileSync(join(WEB, '404.html'), 'utf8') } };
  return edge('pages.js').replace('__ROUTE__', () => edge('route.js').replace(/^export /m, '')).replace('__FILES__', () => JSON.stringify(files)).replace('__NOT_FOUND__', () => JSON.stringify(notFound));
}
