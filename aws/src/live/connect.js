import { PutCommand } from '@aws-sdk/lib-dynamodb';
import { Problem, hash } from '../../../src/event.js';
import { read, ddb, TABLE, shard } from '../store.js';

export const PROTOCOL = 'nimantran-live';
export const CONNECTION_SECONDS = 2 * 3600;
const PASS = /^(host|guest)\.([a-z2-9]{12})\.([a-z2-9]{20,32})$/;

export const livePk = eventId => 'LIVE#' + eventId;

export function credentials(offered = '') {
  const protocols = offered.split(',').map(p => p.trim());
  if (!protocols.includes(PROTOCOL)) return null;
  const pass = protocols.map(p => PASS.exec(p)).find(Boolean);
  return pass ? { role: pass[1], eventId: pass[2], token: pass[3] } : null;
}

async function admit({ role, eventId, token }) {
  if (role === 'host') {
    const keyHash = await hash(token);
    return read(eventId, b => b.meta.keyHash === keyHash ? { role } : null);
  }
  return read(eventId, b => ({ role, guestId: b.byToken(token).id }));
}

const header = (event, name) => Object.entries(event.headers ?? {}).find(([k]) => k.toLowerCase() === name)?.[1];

export const handler = event => admitConnection(event, Date.now());

export async function admitConnection(event, now) {
  const asked = credentials(header(event, 'sec-websocket-protocol'));
  const who = asked && await admit(asked).catch(e => { if (e instanceof Problem) return null; throw e; });
  if (!who) return { statusCode: 403 };
  const Item = {
    pk: livePk(asked.eventId), sk: event.requestContext.connectionId, role: who.role,
    ...(who.guestId && { guestId: who.guestId, shard: shard(who.guestId) }),
    ttl: Math.floor(now / 1000) + CONNECTION_SECONDS,
  };
  await ddb.send(new PutCommand({ TableName: TABLE, Item }));
  return { statusCode: 200, headers: { 'Sec-WebSocket-Protocol': PROTOCOL } };
}
