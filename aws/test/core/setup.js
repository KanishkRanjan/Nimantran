// Each test file gets its own table in the local database. Start it with npm run db.
import { randomUUID } from 'node:crypto';
process.env.DDB_ENDPOINT ||= 'http://localhost:8101'; process.env.TABLE = 'test-' + randomUUID();
export const store = await import('../../src/store.js');
await (await import('../../src/dev-server.js')).ensureTable().catch(e => { console.error('No local database. Run npm run db first.'); throw e; });

export const ist = h => new Date(Date.now() + h * 3600e3 + 330 * 60e3).toISOString().slice(0, 16);
export const details = ({ start = ist(72), ...more } = {}) => ({ title: 'Test event', hosts: [{ name: 'Test family', phone: '' }], venue: 'Hall', city: 'Udaipur', sessions: [{ type: 'main', start }], lang: 'en', ...more });
export const trip = { mode: 'flight', number: 'ZZ101', dep: ist(24), arr: ist(26), drop: 'Airport' };
export const KEY = `flight|ZZ101|${trip.dep.slice(0, 10)}`;
export const route = (seats, more = {}) => ({ label: 'Train', mode: 'train', number: '12963', dep: ist(25), arr: ist(37), drop: 'Station', seats, changes: 0, ...more });
export const people = (n, size = 1, more = {}) => Array.from({ length: n }, (_, i) => ({ name: 'G' + i, size, rsvp: 'yes', trip, ...more }));
export const dump = async id => { const { QueryCommand } = await import('@aws-sdk/lib-dynamodb'), out = []; let k; do { const r = await store.ddb.send(new QueryCommand({ TableName: store.TABLE, ConsistentRead: true, KeyConditionExpression: 'pk = :p', ExpressionAttributeValues: { ':p': 'E#' + id }, ExclusiveStartKey: k })); out.push(...r.Items); k = r.LastEvaluatedKey; } while (k); return out; };
