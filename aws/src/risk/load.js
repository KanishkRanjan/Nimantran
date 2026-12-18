import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import { KEYS } from './data.js';

let s3;
export const io = {
  read: name => readFile(new URL(`./history/${name}.json`, import.meta.url), 'utf8'),
  put: (Bucket, Key, Body, Metadata) => (s3 ||= new S3Client({})).send(new PutObjectCommand({ Bucket, Key, Body, Metadata, ContentType: 'application/json' }))
};

export const TABLES = ['climate', 'airlines'];

export async function loadHistory(bucket) {
  if (!bucket) throw new Error('Set RISK_BUCKET to the stack output RiskBucketName.');
  const done = [];
  for (const name of TABLES) {
    const body = await io.read(name), table = JSON.parse(body);
    if (!table.url || !table.checked) throw new Error(`${name} has no source or date.`);
    await io.put(bucket, KEYS[name], body, { source: table.url, checked: table.checked });
    done.push({ key: KEYS[name], source: table.url, checked: table.checked });
  }
  return done;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(JSON.stringify(await loadHistory(process.env.RISK_BUCKET), null, 1));
