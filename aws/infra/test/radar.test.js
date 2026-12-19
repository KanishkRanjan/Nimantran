import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { App } from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import { Nimantran } from '../lib/stack.js';
import { ROOT } from '../lib/pages.js';
import { REGION } from '../lib/region.js';

const t = Template.fromStack(new Nimantran(new App(), 'Nimantran', { env: { account: '111111111111', region: REGION } }));
const all = type => Object.entries(t.findResources(type));
const logical = prefix => all('AWS::Lambda::Function').concat(all('AWS::IAM::Role')).find(([n]) => n.startsWith(prefix))[0];
const statements = rolePrefix => all('AWS::IAM::Policy').filter(([, p]) => p.Properties.Roles.some(r => r.Ref.startsWith(rolePrefix))).flatMap(([, p]) => p.Properties.PolicyDocument.Statement);
const fnName = logical('RadarFn'), roleName = logical('RadarSchedulerRole');
const fn = t.toJSON().Resources[fnName];
const radarRole = fn.Properties.Role['Fn::GetAtt'][0];

test('the scheduler role can invoke only the radar function, and only Scheduler in this account can assume it', () => {
  const s = statements(roleName);
  assert.deepEqual(s, [{ Action: 'lambda:InvokeFunction', Effect: 'Allow', Resource: { 'Fn::GetAtt': [fnName, 'Arn'] } }]);
  const role = t.toJSON().Resources[roleName].Properties;
  assert.equal(role.ManagedPolicyArns, undefined); assert.equal(role.Policies, undefined);
  assert.deepEqual(role.AssumeRolePolicyDocument.Statement, [{ Action: 'sts:AssumeRole', Effect: 'Allow', Principal: { Service: 'scheduler.amazonaws.com' }, Condition: { StringEquals: { 'aws:SourceAccount': '111111111111' } } }]);
});

test('the radar function holds exactly the permissions it uses, each on one resource', () => {
  const s = statements(radarRole).map(x => [[x.Action].flat().join(','), JSON.stringify(x.Resource)]);
  assert.deepEqual(s.map(([a]) => a), ['scheduler:CreateSchedule', 'iam:PassRole', 'events:PutEvents', 'dynamodb:GetItem,dynamodb:Query,dynamodb:UpdateItem']);
  assert.match(s[0][1], /:scheduler:ap-southeast-2:111111111111:schedule\/nimantran-radar\/\*/);
  assert.match(s[1][1], new RegExp(`"${roleName}","Arn"`));
  assert.match(s[2][1], /:events:ap-southeast-2:111111111111:event-bus\/default/);
  assert.match(s[3][1], /Table/);
  assert.deepEqual(statements(radarRole)[1].Condition, { StringEquals: { 'iam:PassedToService': 'scheduler.amazonaws.com' } });
});

test('the radar has its own schedule group, removed with the stack', () => {
  t.hasResourceProperties('AWS::Scheduler::ScheduleGroup', { Name: 'nimantran-radar' });
  for (const [, g] of all('AWS::Scheduler::ScheduleGroup')) assert.notEqual(g.DeletionPolicy, 'Retain');
});

test('the radar function has every setting its code reads', () => {
  const set = Object.keys(fn.Properties.Environment.Variables), code = readFileSync(join(ROOT, 'aws/src/radar/radar.js'), 'utf8');
  for (const [, v] of code.matchAll(/process\.env\.(\w+)/g)) assert.ok(set.includes(v), v);
  assert.deepEqual(fn.Properties.Environment.Variables.RADAR_ROLE_ARN, { 'Fn::GetAtt': [roleName, 'Arn'] });
});
