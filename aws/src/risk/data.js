import { S3Client, GetObjectCommand } from '@aws-sdk/client-s3';
import climate from './history/climate.json' with { type: 'json' };
import airlines from './history/airlines.json' with { type: 'json' };

export const BUNDLED = Object.freeze({ climate, airlines, alerts: null, notices: null, news: null });
export const KEYS = { climate: 'history/climate.json', airlines: 'history/airlines.json', alerts: 'alerts/latest.json', notices: 'notices/latest.json' };

let s3;
export const io = {
  bucket: () => process.env.RISK_BUCKET,
  async get(Bucket, Key) {
    try {
      const res = await (s3 ||= new S3Client({})).send(new GetObjectCommand({ Bucket, Key }));
      return await res.Body.transformToString();
    } catch (e) { if (e?.name === 'NoSuchKey') return null; throw e; }
  }
};

export async function loadData({ news = null } = {}) {
  const bucket = io.bucket(), out = { ...BUNDLED, news };
  if (!bucket) return out;
  await Promise.all(Object.entries(KEYS).map(async ([name, key]) => {
    const text = await io.get(bucket, key);
    if (text) out[name] = JSON.parse(text);
  }));
  return out;
}
