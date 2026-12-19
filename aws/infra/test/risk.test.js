import test from 'node:test';
import assert from 'node:assert/strict';
import { App } from 'aws-cdk-lib';
import { Template, Match } from 'aws-cdk-lib/assertions';
import { Nimantran } from '../lib/stack.js';
import { PULL_MINUTES } from '../lib/risk.js';
import { REGION } from '../lib/region.js';

const t = Template.fromStack(new Nimantran(new App(), 'Nimantran', { env: { account: '111111111111', region: REGION } }));
const all = type => Object.entries(t.findResources(type));
const fnNamed = prefix => all('AWS::Lambda::Function').find(([n]) => n.startsWith(prefix));
const statements = prefix => all('AWS::IAM::Policy').filter(([n]) => n.startsWith(prefix)).flatMap(([, p]) => p.Properties.PolicyDocument.Statement);
const riskBucket = () => all('AWS::S3::Bucket').find(([n]) => n.startsWith('RiskData'));
const onRisk = s => JSON.stringify(s.Resource).includes(riskBucket()[0]);

test('the risk bucket is private, encrypted, HTTPS-only and erased with the stack', () => {
  const [name, b] = riskBucket();
  assert.deepEqual(b.Properties.PublicAccessBlockConfiguration, { BlockPublicAcls: true, BlockPublicPolicy: true, IgnorePublicAcls: true, RestrictPublicBuckets: true });
  assert.ok(b.Properties.BucketEncryption); assert.equal(b.DeletionPolicy, 'Delete');
  const policy = all('AWS::S3::BucketPolicy').find(([, p]) => JSON.stringify(p.Properties.Bucket).includes(name))[1];
  assert.ok(policy.Properties.PolicyDocument.Statement.some(s => s.Effect === 'Deny' && s.Condition.Bool['aws:SecureTransport'] === 'false'));
});

test('the alert puller runs every half hour and knows the bucket', () => {
  const [name, fn] = fnNamed('RiskPullFn');
  assert.equal(fn.Properties.Timeout, 60); assert.equal(fn.Properties.Runtime, 'nodejs22.x');
  assert.ok(fn.Properties.Environment.Variables.RISK_BUCKET);
  t.hasResourceProperties('AWS::Events::Rule', { ScheduleExpression: `rate(${PULL_MINUTES} minutes)`, State: 'ENABLED', Targets: [Match.objectLike({ Arn: { 'Fn::GetAtt': [name, 'Arn'] }, RetryPolicy: { MaximumRetryAttempts: 0 } })] });
});

test('the puller may only write the alerts file', () => {
  const mine = statements('RiskPullFn').filter(onRisk);
  assert.equal(mine.length, 1); assert.equal(mine[0].Action, 's3:PutObject');
  assert.match(JSON.stringify(mine[0].Resource), /\/alerts\/\*/);
  assert.ok(!statements('RiskPullFn').some(s => /dynamodb:(Put|Update|Delete)/.test(JSON.stringify(s.Action))));
});

test('the API may only read the risk tables, never write them', () => {
  const mine = statements('ApiFn').filter(onRisk);
  assert.equal(mine.length, 1); assert.equal(mine[0].Action, 's3:GetObject');
  const on = JSON.stringify(mine[0].Resource);
  for (const p of ['history', 'alerts', 'notices']) assert.ok(on.includes(`/${p}/*`), p);
  assert.ok(fnNamed('ApiFn')[1].Properties.Environment.Variables.RISK_BUCKET);
});

test('a failing puller raises an alarm, and the bucket name is an output', () => {
  t.hasResourceProperties('AWS::CloudWatch::Alarm', { MetricName: 'Errors', Dimensions: [{ Name: 'FunctionName', Value: { Ref: fnNamed('RiskPullFn')[0] } }], Threshold: 2 });
  t.hasOutput('RiskBucketName', {});
});
