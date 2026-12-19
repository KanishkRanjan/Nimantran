import test from 'node:test';
import assert from 'node:assert/strict';
import { App } from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import { Nimantran } from '../lib/stack.js';
import { REPLAN_TRIGGERS, REPLAN_SOURCES } from '../lib/replan.js';
import { REGION } from '../lib/region.js';

const t = Template.fromStack(new Nimantran(new App(), 'Nimantran', { env: { account: '111111111111', region: REGION } }));
const all = type => Object.entries(t.findResources(type));
const fnName = all('AWS::Lambda::Function').find(([n]) => n.startsWith('ReplanFn'))[0];

test('disruption events start the re-plan function through one rule', () => {
  const rule = all('AWS::Events::Rule').find(([, r]) => r.Properties.EventPattern?.['detail-type']?.includes('replan.simulated'))[1].Properties;
  assert.deepEqual(rule.EventPattern['detail-type'], REPLAN_TRIGGERS); assert.deepEqual(rule.EventPattern.source, REPLAN_SOURCES);
  assert.deepEqual(rule.Targets[0].Arn, { 'Fn::GetAtt': [fnName, 'Arn'] });
});

test('approved plans reach the re-plan function from the table stream', () => {
  const m = all('AWS::Lambda::EventSourceMapping').find(([, x]) => JSON.stringify(x.Properties.FunctionName).includes(fnName))[1].Properties;
  assert.equal(m.FunctionResponseTypes[0], 'ReportBatchItemFailures'); assert.match(JSON.stringify(m.FilterCriteria), /OUT#/);
});

test('the re-plan function may put events on the default bus and use the table, and nothing else', () => {
  const role = t.toJSON().Resources[fnName].Properties.Role['Fn::GetAtt'][0];
  const s = all('AWS::IAM::Policy').filter(([, p]) => p.Properties.Roles.some(r => r.Ref === role)).flatMap(([, p]) => p.Properties.PolicyDocument.Statement);
  const actions = s.flatMap(x => [x.Action].flat()); assert.ok(actions.includes('events:PutEvents'));
  assert.ok(actions.every(a => a.startsWith('dynamodb:') || a === 'events:PutEvents' || a.startsWith('sqs:')), actions.join());
});
