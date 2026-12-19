import test from 'node:test';
import assert from 'node:assert/strict';
import { App } from 'aws-cdk-lib';
import { Template, Match } from 'aws-cdk-lib/assertions';
import { Nimantran } from '../lib/stack.js';
import { REGION } from '../lib/region.js';

const HEX = '0123456789abcdef0123456789abcdef', whatsapp = { phone: 'phone-number-id-' + HEX, waba: 'waba-' + HEX, number: '15550009999' };
const stack = more => Template.fromStack(new Nimantran(new App(), 'Nimantran', { env: { account: '111111111111', region: REGION }, ...more }));
const t = stack({ whatsapp }), all = type => Object.entries(t.findResources(type)), text = v => JSON.stringify(v);
const statements = prefix => all('AWS::IAM::Policy').filter(([n]) => n.startsWith(prefix)).flatMap(([, p]) => p.Properties.PolicyDocument.Statement);

test('WhatsApp is built only when its phone, account and number are given, and checks them', () => {
  stack({}).resourceCountIs('AWS::SNS::Topic', 0);
  assert.throws(() => stack({ whatsapp: { ...whatsapp, number: '+91 98' } }), /whatsappNumber/);
  assert.throws(() => stack({ whatsapp: { ...whatsapp, phone: 'arn:aws:x' } }), /whatsappPhone/);
});

test('messages arrive on a topic that feeds the helpline function, with a dead-letter queue', () => {
  t.resourceCountIs('AWS::SNS::Topic', 1);
  const [, sub] = all('AWS::SNS::Subscription')[0];
  assert.equal(sub.Properties.Protocol, 'lambda'); assert.match(text(sub.Properties.Endpoint), /HelplineFn/); assert.match(text(sub.Properties.RedrivePolicy), /WhatsAppDead/);
  t.hasResourceProperties('AWS::CloudWatch::Alarm', { AlarmDescription: Match.stringLikeRegexp('WhatsApp') });
});

test('End User Messaging may only publish to that topic, through a role it alone can assume', () => {
  const [, role] = all('AWS::IAM::Role').find(([n]) => n.startsWith('WhatsAppPublisher'));
  assert.deepEqual(role.Properties.AssumeRolePolicyDocument.Statement[0].Principal, { Service: 'social-messaging.amazonaws.com' });
  assert.ok(role.Properties.AssumeRolePolicyDocument.Statement[0].Condition.StringEquals['aws:SourceAccount']);
  const s = statements('WhatsAppPublisher'); assert.deepEqual(s.map(x => x.Action), ['sns:Publish']); assert.match(text(s[0].Resource), /WhatsAppInbound/);
});

test('the account’s event destination is set to the topic in CDK, and cleared on delete', () => {
  const [, cr] = all('Custom::AWS').find(([n]) => n.startsWith('WhatsAppEvents'));
  const create = text(cr.Properties.Create), remove = text(cr.Properties.Delete);
  assert.match(create, /PutWhatsAppBusinessAccountEventDestinations/); assert.match(create, new RegExp(whatsapp.waba)); assert.match(create, /WhatsAppInbound/); assert.match(create, /WhatsAppPublisher/);
  assert.match(remove, /\\"eventDestinations\\":\[\]/);
  const s = statements('WhatsAppEvents');
  assert.deepEqual(s.map(x => x.Action).sort(), ['iam:PassRole', 'social-messaging:PutWhatsAppBusinessAccountEventDestinations']);
  assert.match(text(s.find(x => x.Action.startsWith('social')).Resource), new RegExp(`waba/${HEX}`));
});

test('the helpline function may send from that one phone number, which it is told', () => {
  const send = statements('HelplineFn').find(x => [x.Action].flat().includes('social-messaging:SendWhatsAppMessage'));
  assert.match(text(send.Resource), new RegExp(`phone-number-id/${HEX}`));
  const [, fn] = all('AWS::Lambda::Function').find(([n]) => n.startsWith('HelplineFn'));
  assert.equal(fn.Properties.Environment.Variables.HELPLINE_WHATSAPP_PHONE, whatsapp.phone);
  assert.equal(fn.Properties.Environment.Variables.HELPLINE_WHATSAPP_NUMBER, whatsapp.number);
});
