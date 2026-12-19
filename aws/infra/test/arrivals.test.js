import test from 'node:test';
import assert from 'node:assert/strict';
import { App } from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import { Nimantran } from '../lib/stack.js';
import { POSITION_ACTIONS, FENCE_ACTIONS, GEOFENCE_EVENT } from '../lib/arrivals.js';
import { REGION } from '../lib/region.js';

const t = Template.fromStack(new Nimantran(new App(), 'Nimantran', { env: { account: '111111111111', region: REGION } }));
const all = type => Object.entries(t.findResources(type));
const only = type => { const list = all(type); assert.equal(list.length, 1, type); return list[0]; };
const policyOf = prefix => all('AWS::IAM::Policy').filter(([n]) => n.startsWith(prefix)).flatMap(([, p]) => p.Properties.PolicyDocument.Statement);
const actions = s => [s.Action].flat();
const fnEnv = prefix => all('AWS::Lambda::Function').find(([n]) => n.startsWith(prefix))[1].Properties.Environment.Variables;
const arnOf = name => ({ 'Fn::GetAtt': [name, 'Arn'] });

test('one tracker that filters by time, linked to one geofence collection', () => {
  const [tracker, tr] = only('AWS::Location::Tracker'), [fences, fc] = only('AWS::Location::GeofenceCollection');
  assert.equal(tr.Properties.TrackerName, 'Nimantran-guests'); assert.equal(tr.Properties.PositionFiltering, 'TimeBased');
  assert.equal(fc.Properties.CollectionName, 'Nimantran-venues');
  const [, link] = only('AWS::Location::TrackerConsumer');
  assert.deepEqual(link.Properties, { TrackerName: 'Nimantran-guests', ConsumerArn: arnOf(fences) });
  assert.ok(link.DependsOn.includes(tracker));
});

test('the API can move a guest on the tracker, keep gate fences and send events, only there', () => {
  const [tracker] = only('AWS::Location::Tracker'), [fences] = only('AWS::Location::GeofenceCollection');
  const geo = policyOf('ApiFn').filter(s => actions(s).some(a => a.startsWith('geo:') || a.startsWith('events:')));
  assert.deepEqual(geo.find(s => actions(s).includes(POSITION_ACTIONS[0])), { Action: POSITION_ACTIONS, Effect: 'Allow', Resource: arnOf(tracker) });
  assert.deepEqual(geo.find(s => actions(s).includes(FENCE_ACTIONS[0])), { Action: FENCE_ACTIONS, Effect: 'Allow', Resource: arnOf(fences) });
  const put = geo.find(s => actions(s).includes('events:PutEvents'));
  assert.match(JSON.stringify(put.Resource), /event-bus\/default/);
  assert.deepEqual(geo.flatMap(actions).filter(a => a.startsWith('geo:')).sort(), [...POSITION_ACTIONS, ...FENCE_ACTIONS].sort(), 'no geo:* wildcard');
  const env = fnEnv('ApiFn');
  assert.equal(env.TRACKER, 'Nimantran-guests'); assert.equal(env.FENCES, 'Nimantran-venues');
});

test('the arrival function hears only ENTER events from our own geofences', () => {
  const [fences] = only('AWS::Location::GeofenceCollection');
  const rule = all('AWS::Events::Rule').map(([, r]) => r.Properties).find(r => r.EventPattern?.source?.[0] === 'aws.geo');
  assert.deepEqual(rule.EventPattern, { source: ['aws.geo'], 'detail-type': [GEOFENCE_EVENT], resources: [arnOf(fences)], detail: { EventType: ['ENTER'] } });
  assert.equal(rule.Targets.length, 1); assert.equal(rule.Targets[0].RetryPolicy.MaximumRetryAttempts, 4);
  assert.match(JSON.stringify(rule.Targets[0].Arn), /ArrivalFn/);
});

test('the arrival function can mark an arrival, forget the guest’s track and send one event, nothing more', () => {
  const [tracker] = only('AWS::Location::Tracker');
  const statements = policyOf('ArrivalFn');
  assert.deepEqual(statements.flatMap(actions).sort(), ['dynamodb:GetItem', 'dynamodb:PutItem', 'dynamodb:Query', 'dynamodb:UpdateItem', 'events:PutEvents', 'geo:BatchDeleteDevicePositionHistory']);
  assert.deepEqual(statements.find(s => actions(s).includes('geo:BatchDeleteDevicePositionHistory')).Resource, arnOf(tracker));
  t.hasResourceProperties('AWS::CloudWatch::Alarm', { AlarmDescription: 'Arrivals at the gate are not being recorded. Guests can still tap “We’ve reached”.' });
});
