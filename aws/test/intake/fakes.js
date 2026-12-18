import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export const FIXTURES = join(import.meta.dirname, 'fixtures');
export const CARDS = { english: 'application/pdf', hindi: 'image/png', mixed: 'image/jpeg' };
export const card = name => readFileSync(join(FIXTURES, { english: 'english.pdf', hindi: 'hindi.png', mixed: 'mixed.jpg' }[name]));
export const output = name => JSON.parse(readFileSync(join(FIXTURES, name + '.bda.json'), 'utf8'));

const body = text => ({ transformToString: async () => text });
const fault = name => Object.assign(new Error(name), { name });
const split = uri => { const m = /^s3:\/\/([^/]+)\/(.+)$/.exec(uri); return { bucket: m[1], key: m[2] }; };

export class FakeS3 {
  constructor() { this.objects = new Map(); this.calls = []; }
  put(bucket, key, value) { this.objects.set(`${bucket}/${key}`, value); }
  async send(cmd) {
    const { Bucket, Key } = cmd.input; this.calls.push([cmd.constructor.name, Key]);
    if (cmd.constructor.name === 'PutObjectCommand') { this.put(Bucket, Key, cmd.input.Body); return {}; }
    if (cmd.constructor.name === 'GetObjectCommand') {
      const v = this.objects.get(`${Bucket}/${Key}`); if (v === undefined) throw fault('NoSuchKey');
      return { Body: body(typeof v === 'string' ? v : JSON.stringify(v)) };
    }
    throw new Error('FakeS3 does not know ' + cmd.constructor.name);
  }
}

export class FakeDataAutomation {
  constructor(s3, outputs, { polls = 2, status = 'Success', match = true } = {}) { Object.assign(this, { s3, outputs, polls, status, match, jobs: new Map(), invoked: [] }); }
  async send(cmd) {
    const name = cmd.constructor.name, input = cmd.input;
    if (name === 'InvokeDataAutomationAsyncCommand') {
      this.invoked.push(input);
      const arn = 'arn:aws:bedrock:us-east-1:111111111111:data-automation-invocation/' + input.clientToken;
      if (!this.jobs.has(arn)) this.jobs.set(arn, { input, left: this.polls });
      return { invocationArn: arn };
    }
    if (name === 'GetDataAutomationStatusCommand') {
      const job = this.jobs.get(input.invocationArn); if (!job) throw fault('ResourceNotFoundException');
      if (job.left-- > 0) return { status: 'InProgress' };
      if (this.status !== 'Success') return { status: this.status, errorType: 'ValidationException' };
      return { status: 'Success', outputConfiguration: { s3Uri: this.write(job.input) } };
    }
    throw new Error('FakeDataAutomation does not know ' + name);
  }
  write({ inputConfiguration, outputConfiguration }) {
    const { bucket, key } = split(inputConfiguration.s3Uri), out = split(outputConfiguration.s3Uri), cardName = key.split('/').pop().split('.')[0];
    const result = `${out.key}0/custom_output/0/result.json`, meta = `${out.key}0/job_metadata.json`;
    this.s3.put(bucket, result, this.outputs[cardName]);
    this.s3.put(bucket, meta, { job_status: 'PROCESSED', semantic_modality: 'DOCUMENT', output_metadata: [{ asset_id: 0, segment_metadata: [{ standard_output_path: `s3://${bucket}/${out.key}0/standard_output/0/result.json`, custom_output_status: this.match ? 'MATCH' : 'NO_MATCH', ...(this.match && { custom_output_path: `s3://${bucket}/${result}` }) }] }] });
    return `s3://${bucket}/${meta}`;
  }
}

export const PLACES = {
  'Neelkamal Lawns, Fatehpura Road, Udaipur, Rajasthan': { PlaceId: 'place-udaipur-1', Title: 'Neelkamal Lawns', Address: { Label: 'Neelkamal Lawns, Fatehpura Road, Udaipur 313001, India' }, Position: [73.6833, 24.6] },
  'गुलमोहर वाटिका, सिविल लाइंस, जयपुर': { PlaceId: 'place-jaipur-1', Title: 'Gulmohar Vatika', Address: { Label: 'Gulmohar Vatika, Civil Lines, Jaipur 302006, India' }, Position: [75.79, 26.9] },
  'Rangoli Banquet, Gomti Nagar, Lucknow': { PlaceId: 'place-lucknow-1', Title: 'Rangoli Banquet', Address: { Label: 'Rangoli Banquet, Gomti Nagar, Lucknow 226010, India' }, Position: [81.0, 26.85] }
};

export class FakePlaces {
  constructor(known = PLACES) { this.known = known; this.asked = []; }
  async send(cmd) {
    if (cmd.constructor.name !== 'SearchTextCommand') throw new Error('FakePlaces does not know ' + cmd.constructor.name);
    this.asked.push(cmd.input);
    const hit = this.known[cmd.input.QueryText];
    return { ResultItems: hit ? [hit] : [] };
  }
}

export function fakeWorld(io, more = {}) {
  const s3 = new FakeS3(), outputs = Object.fromEntries(Object.keys(CARDS).map(n => [n, output(n)]));
  const bda = new FakeDataAutomation(s3, outputs, more), places = new FakePlaces();
  Object.assign(io, { s3, bda, places, sleep: async () => {} });
  return { s3, bda, places, outputs };
}

export const TICKETS = { train: 'application/pdf', flight: 'image/jpeg', badnumber: 'image/png' };

export function fakeTicketWorld(io, more = {}) {
  const s3 = new FakeS3(), outputs = Object.fromEntries(Object.keys(TICKETS).map(n => [n, output(n)]));
  const bda = new FakeDataAutomation(s3, outputs, more);
  Object.assign(io, { s3, bda, sleep: async () => {} });
  return { s3, bda, outputs };
}
