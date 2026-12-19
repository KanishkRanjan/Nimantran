import test from 'node:test';
import assert from 'node:assert/strict';
import { App } from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import { Nimantran } from '../lib/stack.js';
import { POSITION_ACTIONS, FENCE_ACTIONS } from '../lib/arrivals.js';
import { REGION } from '../lib/region.js';

const t = Template.fromStack(new Nimantran(new App(), 'Nimantran', { env: { account: '111111111111', region: REGION } }));
const statements = Object.entries(t.findResources('AWS::IAM::Policy')).flatMap(([name, p]) => p.Properties.PolicyDocument.Statement.map(s => ({ name, actions: [s.Action].flat(), resource: s.Resource })));
const geo = statements.filter(s => s.actions.some(a => a.startsWith('geo')) && !s.name.startsWith('IntakeFn') && !s.actions.includes('geo-routes:OptimizeWaypoints') && !s.actions.some(x => [...POSITION_ACTIONS, ...FENCE_ACTIONS].includes(x)));
const arn = service => ({ 'Fn::Join': ['', ['arn:', { Ref: 'AWS::Partition' }, `:${service}:ap-southeast-2::provider/default`]] });

test('only the API may find a route, and only on the default Location Service routes', () => {
  const routes = geo.filter(s => s.actions.includes('geo-routes:CalculateRoutes'));
  assert.equal(routes.length, 1); assert.match(routes[0].name, /^ApiFn/);
  assert.deepEqual(routes[0].actions, ['geo-routes:CalculateRoutes', 'geo-routes:CalculateRouteMatrix']); assert.deepEqual(routes[0].resource, arn('geo-routes'));
});

test('only the API may geocode a street, and only on the default Location Service places', () => {
  const places = geo.filter(s => s.actions.includes('geo-places:Geocode'));
  assert.equal(places.length, 1); assert.match(places[0].name, /^ApiFn/);
  assert.deepEqual(places[0].actions, ['geo-places:Geocode']); assert.deepEqual(places[0].resource, arn('geo-places'));
});

test('maps adds no other permission and no resource beyond the control room map key (intake\'s place search, the pickups\' stop ordering and the arrivals tracker aside)', () => {
  const others = geo.filter(s => !s.actions.some(a => a.startsWith('geo-routes') || a.startsWith('geo-places')));
  assert.equal(geo.length, 2 + others.length);
  assert.deepEqual(others.flatMap(s => s.actions), ['geo:DescribeKey']);
  assert.deepEqual(Object.values(t.toJSON().Resources).filter(r => r.Type.startsWith('AWS::Location')).map(r => r.Type).sort(), ['AWS::Location::APIKey', 'AWS::Location::GeofenceCollection', 'AWS::Location::Tracker', 'AWS::Location::TrackerConsumer']);
});
