import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { App } from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import { Nimantran } from '../lib/stack.js';
import { REGION } from '../lib/region.js';
import { SITE_PATHS, pageHeaders } from '../lib/site.js';

const build = props => new Nimantran(new App(), 'Nimantran', { env: { account: '111111111111', region: REGION }, ...props });
const t = Template.fromStack(build({ cdn: false })), withCdn = Template.fromStack(build({}));
const all = (template, type) => Object.entries(template.findResources(type));
const text = v => JSON.stringify(v);
const siteFn = () => all(t, 'AWS::Lambda::Function').find(([n]) => n.startsWith('SiteFn'))[1];
const policyOf = prefix => all(t, 'AWS::IAM::Policy').filter(([n]) => n.startsWith(prefix)).flatMap(([, p]) => p.Properties.PolicyDocument.Statement);

test('without CloudFront the stack makes no CloudFront resource at all', () => {
  assert.deepEqual(Object.keys(t.toJSON().Resources).map(id => t.toJSON().Resources[id].Type).filter(type => type.startsWith('AWS::CloudFront::')), []);
  assert.ok(all(withCdn, 'AWS::CloudFront::Distribution').length === 1);
  assert.equal(all(withCdn, 'AWS::Lambda::Function').filter(([n]) => n.startsWith('SiteFn')).length, 0);
});

test('API Gateway serves the pages: GET and HEAD on every path go to the page function, and /api still goes to the API', () => {
  const routes = all(t, 'AWS::ApiGatewayV2::Route').map(([, r]) => r.Properties.RouteKey);
  for (const path of SITE_PATHS) for (const method of ['GET', 'HEAD']) assert.ok(routes.includes(`${method} ${path}`), `${method} ${path}`);
  assert.ok(routes.includes('ANY /api/{proxy+}'));
});

test('the site address is the API address, and there is no distribution to clear', () => {
  const outputs = t.toJSON().Outputs;
  assert.match(text(outputs.SiteUrl.Value), /"Api[0-9A-F]+","ApiEndpoint"/); assert.equal(outputs.DistributionId, undefined);
  assert.ok(withCdn.toJSON().Outputs.DistributionId);
});

test('the page function reads only the site bucket and gets the headers, the live address and every setting its code reads', () => {
  const env = siteFn().Properties.Environment.Variables, code = readFileSync(new URL('../../src/site/handler.js', import.meta.url), 'utf8');
  for (const [, v] of code.matchAll(/process\.env\.(\w+)/g)) assert.ok(v in env, v);
  assert.match(text(env.LIVE_URL), /wss:\/\//); assert.match(text(env.LIVE_URL), /\/live/);
  const headers = text(env.PAGE_HEADERS);
  for (const part of ["default-src 'none'", "frame-ancestors 'none'", "connect-src 'self' wss://", 'maps.geo.ap-southeast-2.amazonaws.com', "media-src 'self' blob: https://", 'microphone=(self)', 'noindex']) assert.ok(headers.includes(part), part);
  const statements = policyOf('SiteFn'), actions = statements.flatMap(s => [s.Action].flat()).sort();
  assert.deepEqual(actions.filter(a => a.startsWith('s3:')), ['s3:GetObject', 's3:ListBucket']);
  assert.match(text(statements.find(s => [s.Action].flat().includes('s3:GetObject')).Resource), /"Site[0-9A-F]+","Arn".*\/\*/);
});

test('the map key accepts the API address as the site', () => {
  const [, key] = all(t, 'AWS::Location::APIKey')[0];
  assert.match(text(key.Properties.Restrictions.AllowReferers), /"Api[0-9A-F]+","ApiEndpoint".*\/\*/);
});

test('voice needs CloudFront, so asking for both is refused', () => {
  assert.throws(() => build({ cdn: false, voice: true }), /through CloudFront/);
});

test('the deploy script clears CloudFront only when there is a distribution, and the cdn flag reaches the stack', () => {
  assert.match(readFileSync(new URL('../deploy.js', import.meta.url), 'utf8'), /if \(out\.DistributionId\) run\('aws', \['cloudfront', 'create-invalidation'/);
  assert.match(readFileSync(new URL('../app.js', import.meta.url), 'utf8'), /cdn: String\(app\.node\.tryGetContext\('cdn'\)\) !== 'false'/);
});

test('pages and the map worker send only the site origin as the referrer, which the map key checks', () => {
  assert.equal(pageHeaders({ live: 'wss://live.test', audio: 'audio.test' })['referrer-policy'], 'strict-origin');
});
