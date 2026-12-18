import { Problem } from '../../../src/wedding.js';
import { json, body, caller, allowed } from '../api.js';
import { routes } from './routes.js';
import { handler as whatsapp } from './whatsapp.js';
import { handler as connect } from './connect-call.js';

export const ASKS_PER_MINUTE = 12;

export async function handler(event) {
  if (event.Records?.[0]?.Sns) return whatsapp(event);
  if (event.Details?.ContactData) return connect(event);
  try {
    const method = event.requestContext.http.method, path = event.rawPath, post = method === 'POST';
    if (!await allowed(caller(event), 'helpline', ASKS_PER_MINUTE)) throw new Problem(429, 'Too many questions at once. Wait a minute and ask again.');
    const token = (event.headers?.authorization || '').replace(/^Bearer /, ''), query = Object.fromEntries(new URLSearchParams(event.rawQueryString || ''));
    for (const r of routes) { const p = r.method === method && path.match(r.path); if (p) return json(await r.run({ params: p.slice(1), token, query, body: post ? body(event) : {} })); }
    throw new Problem(404, 'Not found.');
  } catch (e) {
    if (e instanceof Problem) return json({ error: e.message }, e.status);
    console.error(JSON.stringify({ error: e?.name, status: e?.$metadata?.httpStatusCode, request: event.requestContext?.requestId }));
    return json({ error: 'The helpline couldn’t answer just now. Ring the family, or try again.' }, 500);
  }
}
