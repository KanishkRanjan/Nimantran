// Starts the container: settings, secret, storage, then the server.
import { GetSecretValueCommand, SecretsManagerClient } from '@aws-sdk/client-secrets-manager';
import { PutCommand } from '@aws-sdk/lib-dynamodb';
import { TABLE, change, ddb, read } from '../src/store.js';
import { bedrock } from './bedrock.js';
import { voiceServer } from './server.js';

const env = process.env, log = o => console.log(JSON.stringify({ at: new Date().toISOString(), ...o }));
const stopFor = error => { log({ event: 'fault', error }); process.exit(1); };
const origins = (env.ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean); if (!origins.length) stopFor('Set ORIGINS.');
const secret = env.VOICE_SECRET || (env.VOICE_SECRET_ARN && await new SecretsManagerClient({}).send(new GetSecretValueCommand({ SecretId: env.VOICE_SECRET_ARN })).then(r => r.SecretString, e => stopFor(e.name)));
if (!secret || secret.length < 32) stopFor('Set VOICE_SECRET_ARN or VOICE_SECRET (32 characters or more).');

// The first use of a ticket writes its nonce; a second use, on any container, fails. TTL clears it.
const spend = ({ nonce, expires }) => ddb.send(new PutCommand({ TableName: TABLE, Item: { pk: 'V#' + nonce, sk: 'TICKET', ttl: expires + 60 }, ConditionExpression: 'attribute_not_exists(pk)' })).then(() => true, e => { if (e.name === 'ConditionalCheckFailedException') return false; throw e; });

const { server, stop } = voiceServer({ secret, origins, read, change, spend, log, openStream: bedrock({ region: env.BEDROCK_REGION || undefined, model: env.VOICE_MODEL_ID || undefined }), maxCalls: Number(env.MAX_CALLS) || 10, perHour: Number(env.CALLS_PER_HOUR) || 20 });
server.listen(Number(env.PORT) || 8080, () => log({ event: 'listening' }));
for (const s of ['SIGTERM', 'SIGINT']) process.once(s, async () => { log({ event: 'stopping' }); await stop(); process.exit(0); });
