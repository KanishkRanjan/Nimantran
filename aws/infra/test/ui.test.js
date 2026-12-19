import test from 'node:test';
import assert from 'node:assert/strict';
import { App } from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import { Nimantran } from '../lib/stack.js';
import { LIVE_PATH, BOOK_ITEMS } from '../lib/ui.js';
import { REGION } from '../lib/region.js';

const t = Template.fromStack(new Nimantran(new App(), 'Nimantran', { env: { account: '111111111111', region: REGION } }));
const all = type => Object.entries(t.findResources(type));
const fnNamed = prefix => all('AWS::Lambda::Function').find(([n]) => n.startsWith(prefix));
const policyOf = prefix => all('AWS::IAM::Policy').filter(([n]) => n.startsWith(prefix)).flatMap(([, p]) => p.Properties.PolicyDocument.Statement);
const actions = s => [s.Action].flat();

test('one WebSocket API, opened only through the connect function, on the live stage', () => {
  const apis = all('AWS::ApiGatewayV2::Api').filter(([, a]) => a.Properties.ProtocolType === 'WEBSOCKET');
  assert.equal(apis.length, 1);
  const routes = all('AWS::ApiGatewayV2::Route').filter(([, r]) => r.Properties.ApiId.Ref === apis[0][0]).map(([, r]) => r.Properties.RouteKey);
  assert.deepEqual(routes, ['$connect']);
  t.hasResourceProperties('AWS::ApiGatewayV2::Stage', { StageName: LIVE_PATH, AutoDeploy: true });
});

test('the connect function can read books and add a connection, nothing more', () => {
  const granted = policyOf('LiveConnectFn').flatMap(actions).sort();
  assert.deepEqual(granted, ['dynamodb:GetItem', 'dynamodb:PutItem', 'dynamodb:Query']);
});

test('the fan-out function can list and forget connections and post only to this API', () => {
  const statements = policyOf('LiveFn').filter(s => !actions(s).some(a => /^dynamodb:(DescribeStream|GetRecords|GetShardIterator|ListStreams)$/.test(a)));
  assert.deepEqual(statements.flatMap(actions).sort(), ['dynamodb:DeleteItem', 'dynamodb:Query', 'execute-api:ManageConnections']);
  const post = statements.find(s => actions(s).includes('execute-api:ManageConnections'));
  assert.match(JSON.stringify(post.Resource), /Live[A-Z0-9]*.*\/live\/POST\/@connections\/\*/);
  const env = fnNamed('LiveFn')[1].Properties.Environment.Variables;
  assert.match(JSON.stringify(env.LIVE_ENDPOINT), /execute-api.*\/live/);
});

test('the fan-out reads book changes only, newest first, and drops what is too old to matter', () => {
  const live = all('AWS::Lambda::EventSourceMapping').map(([, m]) => m.Properties).find(m => m.FunctionName.Ref.startsWith('LiveFn'));
  assert.equal(live.StartingPosition, 'LATEST');
  assert.deepEqual(live.FilterCriteria.Filters.map(f => JSON.parse(f.Pattern).dynamodb.Keys.sk.S[0].prefix), BOOK_ITEMS);
  assert.ok(live.MaximumRecordAgeInSeconds <= 300);
  assert.ok(!BOOK_ITEMS.some(p => 'OUT#x'.startsWith(p) || 'L#x'.startsWith(p)));
});

test('every lane event on the default bus reaches the fan-out', () => {
  const [, rule] = all('AWS::Events::Rule').find(([n]) => n.startsWith('LaneEventsToLive'));
  assert.deepEqual(rule.Properties.EventPattern, { source: [{ prefix: 'nimantran.' }] });
  assert.match(JSON.stringify(rule.Properties.Targets[0].Arn), /LiveFn/);
});

test('the site serves the socket at /live, uncached, with the viewer headers the handshake needs', () => {
  const cdn = all('AWS::CloudFront::Distribution')[0][1].Properties.DistributionConfig;
  const b = cdn.CacheBehaviors.find(x => x.PathPattern === `/${LIVE_PATH}`);
  assert.equal(b.CachePolicyId, '4135ea2d-6df8-44a3-9df3-4b5a84be39ad');
  assert.equal(b.OriginRequestPolicyId, 'b689b0a8-53d0-40ab-baf2-68738e2966ac');
  assert.equal(b.ViewerProtocolPolicy, 'https-only');
  assert.equal(fnNamed('ApiFn')[1].Properties.Environment.Variables.LIVE, 'on');
});

test('the map key only loads Amazon Location tiles, only from this site, and only its own value is read back', () => {
  const [, key] = all('AWS::Location::APIKey')[0];
  const r = key.Properties.Restrictions;
  assert.deepEqual(r.AllowActions, ['geo-maps:GetTile', 'geo-maps:GetStaticMap']);
  assert.match(JSON.stringify(r.AllowResources), /geo-maps:ap-southeast-2::provider\/default/);
  assert.match(JSON.stringify(r.AllowReferers), /DomainName.*\/\*/);
  const read = all('AWS::IAM::Policy').flatMap(([, p]) => p.Properties.PolicyDocument.Statement).filter(s => actions(s).includes('geo:DescribeKey'));
  assert.equal(read.length, 1);
  assert.match(JSON.stringify(read[0].Resource), /MapKey.*KeyArn/);
  assert.match(JSON.stringify(fnNamed('ApiFn')[1].Properties.Environment.Variables.MAP_STYLE), /maps\.geo\.ap-southeast-2\..*\/v2\/styles\/Standard\/descriptor\?key=/);
});
