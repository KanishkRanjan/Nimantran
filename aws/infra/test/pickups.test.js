import test from 'node:test';
import assert from 'node:assert/strict';
import { App } from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import { Nimantran } from '../lib/stack.js';
import { OPTIMIZE } from '../lib/pickups.js';
import { ROUTE_ACTIONS } from '../lib/maps.js';
import { REGION } from '../lib/region.js';

const t = Template.fromStack(new Nimantran(new App(), 'Nimantran', { env: { account: '111111111111', region: REGION } }));
const statements = Object.entries(t.findResources('AWS::IAM::Policy')).flatMap(([name, p]) => p.Properties.PolicyDocument.Statement.map(s => ({ name, actions: [s.Action].flat(), on: JSON.stringify(s.Resource) })));
const optimizing = statements.filter(s => s.actions.includes(OPTIMIZE));

test('only the API may order pickup stops, and only with the AWS-run routes provider', () => {
  assert.equal(optimizing.length, 1); assert.match(optimizing[0].name, /^ApiFn/);
  assert.deepEqual(optimizing[0].actions, [OPTIMIZE]);
  assert.match(optimizing[0].on, /arn:.*:geo-routes:.*ap-southeast-2::provider\/default/);
});
test('pickups add no other routes permission and create no billable resource', () => {
  const known = [OPTIMIZE, ...ROUTE_ACTIONS];
  assert.ok(!statements.some(s => s.actions.some(a => a.startsWith('geo-routes') && !known.includes(a))));
  assert.deepEqual(Object.keys(t.findResources('AWS::Location::RouteCalculator')), []);
});
