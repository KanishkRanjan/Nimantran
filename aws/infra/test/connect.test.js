import test from 'node:test';
import assert from 'node:assert/strict';
import { App } from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import { Nimantran } from '../lib/stack.js';
import { flowContent } from '../lib/connect.js';
import { REGION } from '../lib/region.js';

const stack = more => Template.fromStack(new Nimantran(new App(), 'Nimantran', { env: { account: '111111111111', region: REGION }, ...more }));
const text = v => JSON.stringify(v);

test('nothing Connect-related is created unless connect is on', () => {
  const t = stack({});
  for (const type of ['AWS::Connect::Instance', 'AWS::Connect::ContactFlow', 'AWS::Connect::PhoneNumber', 'AWS::Connect::IntegrationAssociation']) t.resourceCountIs(type, 0);
  assert.ok(!text(t.toJSON()).includes('connect.amazonaws.com'));
  assert.ok(!text(stack({ connect: false }).toJSON()).includes('AWS::Connect'));
});

test('with the flag there is one instance, one flow, and one number in the US by default', () => {
  const t = stack({ connect: {} });
  for (const type of ['AWS::Connect::Instance', 'AWS::Connect::ContactFlow', 'AWS::Connect::PhoneNumber', 'AWS::Connect::IntegrationAssociation']) t.resourceCountIs(type, 1);
  t.hasResourceProperties('AWS::Connect::PhoneNumber', { CountryCode: 'US', Type: 'DID' });
  t.hasResourceProperties('AWS::Connect::Instance', { Attributes: { InboundCalls: true, OutboundCalls: false } });
  const [instance] = Object.values(t.findResources('AWS::Connect::Instance'));
  assert.deepEqual(instance.Properties.InstanceAlias, { 'Fn::Join': ['-', ['nimantran-helpline', { Ref: 'AWS::AccountId' }]] }, 'a Connect-managed instance needs an alias, kept unique per account');
});

test('the country is a parameter and India is refused with a pointer to the question', () => {
  stack({ connect: { country: 'GB' } }).hasResourceProperties('AWS::Connect::PhoneNumber', { CountryCode: 'GB' });
  assert.throws(() => stack({ connect: { country: 'IN' } }), /India/);
});

test('only Connect may invoke the helpline function, and only for that instance', () => {
  const t = stack({ connect: {} });
  const perms = Object.values(t.findResources('AWS::Lambda::Permission')).filter(p => p.Properties.Principal === 'connect.amazonaws.com');
  assert.equal(perms.length, 1);
  assert.equal(perms[0].Properties.Action, 'lambda:InvokeFunction');
  assert.match(text(perms[0].Properties.FunctionName), /HelplineFn/);
  assert.match(text(perms[0].Properties.SourceArn), /ConnectInstance/);
  assert.ok(perms[0].Properties.SourceAccount);
});

test('Connect adds no IAM permission to any role, and the flow calls the helpline function with the event', () => {
  const before = stack({}).findResources('AWS::IAM::Policy'), after = stack({ connect: { eventId: 'abc123' } });
  assert.deepEqual(Object.keys(after.findResources('AWS::IAM::Policy')).sort(), Object.keys(before).sort());
  assert.ok(!text(after.findResources('AWS::IAM::Policy')).includes('connect:'));
  const flow = text(Object.values(after.findResources('AWS::Connect::ContactFlow'))[0].Properties.Content);
  assert.match(flow, /HelplineFn/); assert.match(flow, /abc123/);
  const parsed = JSON.parse(flowContent('arn:aws:lambda:ap-southeast-2:1:function:f', 'e1'));
  assert.ok(parsed.Actions.every(a => parsed.Actions.some(b => b.Identifier === a.Transitions?.NextAction) || !a.Transitions?.NextAction));
  assert.ok(parsed.Actions.some(a => /AI helpline/.test(a.Parameters.Text ?? '')));
});
