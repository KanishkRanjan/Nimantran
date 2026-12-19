import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { App } from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import { Nimantran } from '../lib/stack.js';
import { ROOT } from '../lib/pages.js';
import { NEWS_MODEL } from '../lib/news.js';
import { REGION } from '../lib/region.js';

const t = Template.fromStack(new Nimantran(new App(), 'Nimantran', { env: { account: '111111111111', region: REGION } }));
const all = type => Object.entries(t.findResources(type));
const fnName = all('AWS::Lambda::Function').find(([n]) => n.startsWith('NewsFn'))[0];
const fn = t.findResources('AWS::Lambda::Function')[fnName].Properties;
const statements = all('AWS::IAM::Policy').filter(([n]) => n.startsWith('NewsFn')).flatMap(([, p]) => p.Properties.PolicyDocument.Statement);
const holding = action => statements.filter(s => [s.Action].flat().includes(action));

test('news watch runs every 30 minutes from an EventBridge schedule', () => {
  t.hasResourceProperties('AWS::Events::Rule', { ScheduleExpression: 'rate(30 minutes)', State: 'ENABLED' });
  const [, rule] = all('AWS::Events::Rule').find(([n]) => n.startsWith('NewsSchedule'));
  assert.equal(rule.Properties.Targets.length, 1); assert.deepEqual(rule.Properties.Targets[0].Arn['Fn::GetAtt'], [fnName, 'Arn']);
  assert.equal(rule.Properties.Targets[0].RetryPolicy.MaximumRetryAttempts, 1);
  t.hasResourceProperties('AWS::Lambda::Permission', { Principal: 'events.amazonaws.com', Action: 'lambda:InvokeFunction' });
});
test('the function has the model and the settings its code reads', () => {
  assert.equal(fn.Environment.Variables.NEWS_MODEL_ID, 'global.amazon.nova-2-lite-v1:0'); assert.equal(NEWS_MODEL, 'global.amazon.nova-2-lite-v1:0');
  assert.equal(fn.Timeout, 300);
  const code = ['handler', 'watch', 'state', 'classify', 'feeds'].map(f => readFileSync(join(ROOT, 'aws/src/news', f + '.js'), 'utf8')).join('\n');
  for (const [, v] of code.matchAll(/process\.env\.(\w+)/g)) assert.ok(v in fn.Environment.Variables, v);
});
test('it may call only Nova 2 Lite, through the global inference profile from Sydney, and nothing else on Bedrock', () => {
  const s = statements.filter(s => [s.Action].flat().some(a => a.startsWith('bedrock:')));
  assert.equal(s.length, 1); assert.deepEqual([s[0].Action].flat(), ['bedrock:InvokeModel']);
  const allowed = JSON.stringify(s[0].Resource);
  assert.match(allowed, /:bedrock:ap-southeast-2:111111111111:inference-profile\/global\.amazon\.nova-2-lite-v1:0/);
  assert.match(allowed, /:bedrock:ap-southeast-2::foundation-model\/amazon\.nova-2-lite-v1:0/);
  assert.match(allowed, /:bedrock:::foundation-model\/amazon\.nova-2-lite-v1:0/);
  assert.equal(allowed.match(/foundation-model/g).length, 2);
});
test('it sends events only to the default bus', () => {
  const [s] = holding('events:PutEvents'); assert.deepEqual([s.Action].flat(), ['events:PutEvents']);
  assert.match(JSON.stringify(s.Resource), /event-bus\/default/);
});
test('on the table it reads, scans for events and writes news, but never deletes', () => {
  const s = statements.filter(s => [s.Action].flat().some(a => a.startsWith('dynamodb:')));
  assert.deepEqual(s.flatMap(x => [x.Action].flat()).filter(a => !a.startsWith('dynamodb:Describe') && !a.startsWith('dynamodb:ListStreams')).sort(), ['dynamodb:GetItem', 'dynamodb:PutItem', 'dynamodb:Query', 'dynamodb:Scan', 'dynamodb:UpdateItem']);
  assert.ok(!statements.some(x => [x.Action].flat().some(a => /Delete|BatchWrite/.test(a))));
});
test('a failing news run raises an alarm', () => t.hasResourceProperties('AWS::CloudWatch::Alarm', { MetricName: 'Errors', Dimensions: [{ Name: 'FunctionName', Value: { Ref: fnName } }], Threshold: 2 }));
