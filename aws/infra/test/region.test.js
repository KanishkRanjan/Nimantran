import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { REGION, ZONE_IDS, TEXT_MODEL, TEXT_PROFILE, DATA_AUTOMATION_PROFILE, DATA_AUTOMATION_REGIONS, VOICE_MODEL, VOICE_REGION } from '../lib/region.js';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');

test('the stack lives in Sydney, the one region this AWS account may use', () => {
  assert.equal(REGION, 'ap-southeast-2');
  assert.deepEqual(ZONE_IDS.map(id => id.split('-')[0]), ['apse2', 'apse2']);
  assert.match(read('../app.js'), /region: REGION/);
  assert.match(read('../deploy.js'), /import \{ REGION \} from '\.\/lib\/region\.js'/);
});

test('text models go through the global Nova 2 Lite profile and cards through the Asia Pacific reader', () => {
  assert.equal(TEXT_PROFILE, `global.${TEXT_MODEL}`);
  assert.equal(DATA_AUTOMATION_PROFILE, 'apac.data-automation-v1');
  assert.ok(DATA_AUTOMATION_REGIONS.includes(REGION));
});

test('live voice calls Nova Sonic in Tokyo, since Sydney does not offer it', () => {
  assert.equal(VOICE_MODEL, 'amazon.nova-2-5-sonic');
  assert.equal(VOICE_REGION, 'ap-northeast-1');
});

test('the map tiles the browser may load come from the same region as the stack', () => {
  assert.match(read('../../../web/_headers'), new RegExp(`https://maps\\.geo\\.${REGION}\\.amazonaws\\.com`));
});
