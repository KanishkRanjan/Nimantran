import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { App } from 'aws-cdk-lib';
import { Template, Match } from 'aws-cdk-lib/assertions';
import { Nimantran } from '../lib/stack.js';
import { ROOT } from '../lib/pages.js';
import { blueprintSchema, ticketBlueprintSchema, KEEP_CARD_DAYS, PROFILE_REGIONS } from '../lib/intake.js';
import { REGION } from '../lib/region.js';

const t = Template.fromStack(new Nimantran(new App(), 'Nimantran', { env: { account: '111111111111', region: REGION } }));
const all = type => Object.entries(t.findResources(type));
const named = (type, prefix) => all(type).filter(([n]) => n.startsWith(prefix));
const intakeFn = () => named('AWS::Lambda::Function', 'IntakeFn')[0][1].Properties;
const statements = () => named('AWS::IAM::Policy', 'IntakeFn').flatMap(([, p]) => p.Properties.PolicyDocument.Statement);
const granted = action => statements().filter(s => [s.Action].flat().includes(action)).flatMap(s => [s.Resource].flat()).map(r => JSON.stringify(r));

test('the invite blueprint is the one in aws/src/intake, as a document blueprint', () => {
  t.hasResourceProperties('AWS::Bedrock::Blueprint', { BlueprintName: 'nimantran-invite-card', Type: 'DOCUMENT', Schema: blueprintSchema() });
});

test('the project uses the blueprint and reads photos of cards as documents', () => {
  const blueprint = named('AWS::Bedrock::Blueprint', 'InviteBlueprint')[0][0], ticketBlueprint = named('AWS::Bedrock::Blueprint', 'TicketBlueprint')[0][0];
  t.hasResourceProperties('AWS::Bedrock::DataAutomationProject', {
    ProjectName: 'nimantran-invite-cards',
    CustomOutputConfiguration: { Blueprints: [blueprint, ticketBlueprint].map(b => ({ BlueprintArn: { 'Fn::GetAtt': [b, 'BlueprintArn'] }, BlueprintStage: 'LIVE' })) },
    OverrideConfiguration: { ModalityRouting: { jpeg: 'DOCUMENT', png: 'DOCUMENT' } }
  });
});

test('cards expire after 90 days and raw Data Automation output after a day', () => {
  t.hasResourceProperties('AWS::S3::Bucket', { LifecycleConfiguration: { Rules: Match.arrayWith([
    Match.objectLike({ Prefix: 'cards/', ExpirationInDays: KEEP_CARD_DAYS, Status: 'Enabled' }),
    Match.objectLike({ Prefix: 'bda/', ExpirationInDays: 1, Status: 'Enabled' })
  ]) } });
  assert.equal(KEEP_CARD_DAYS, 90);
});

test('the reader has time to wait for Data Automation and every setting its code reads', () => {
  const f = intakeFn(), vars = f.Environment.Variables, code = readFileSync(join(ROOT, 'aws/src/intake/invite.js'), 'utf8');
  assert.equal(f.Timeout, 300);
  for (const v of ['TABLE', ...new Set([...code.matchAll(/env\('(\w+)'\)/g)].map(m => m[1]))]) assert.ok(vars[v], v);
  assert.deepEqual(Object.keys(vars).filter(v => v.startsWith('INTAKE_')).sort(), ['INTAKE_BUCKET', 'INTAKE_PROFILE_ARN', 'INTAKE_PROJECT_ARN']);
  assert.match(JSON.stringify(vars.INTAKE_PROFILE_ARN), /data-automation-profile\/apac\.data-automation-v1/);
});

test('the reader holds exactly the permissions it needs, each on its own resource', () => {
  const actions = statements().flatMap(s => [s.Action].flat()).filter(a => !/^(logs|xray):/.test(a)).sort();
  assert.deepEqual(actions, ['bedrock:GetDataAutomationStatus', 'bedrock:InvokeDataAutomationAsync', 'dynamodb:PutItem', 'geo-places:SearchText', 'geo-routes:CalculateRoutes', 's3:GetObject', 's3:PutObject']);
  assert.deepEqual(granted('dynamodb:PutItem').length, 1); assert.match(granted('dynamodb:PutItem')[0], /Table/);
  assert.deepEqual(granted('s3:GetObject').map(r => r.match(/\/(cards|bda)\/\*/)[1]).sort(), ['bda', 'cards']);
  assert.deepEqual(granted('s3:PutObject').map(r => r.match(/\/(cards|bda)\/\*/)[1]), ['bda']);
  const invoke = granted('bedrock:InvokeDataAutomationAsync');
  assert.match(invoke[0], /InviteProject.*ProjectArn/);
  assert.deepEqual(invoke.slice(1).map(r => r.match(/bedrock:([a-z0-9-]+):/)[1]), PROFILE_REGIONS);
  for (const r of invoke.slice(1)) assert.match(r, /data-automation-profile\/apac\.data-automation-v1/);
  assert.match(granted('bedrock:GetDataAutomationStatus')[0], /bedrock:ap-southeast-2:111111111111:data-automation-invocation\/\*/);
  assert.match(granted('geo-places:SearchText')[0], /geo-places:ap-southeast-2::provider\/default/);
  assert.match(granted('geo-routes:CalculateRoutes')[0], /geo-routes:ap-southeast-2::provider\/default/);
  for (const r of statements().flatMap(s => [s.Resource].flat())) assert.notEqual(r, '*');
});

test('only the invite and ticket readers can read the forwarded cards', () => {
  const others = all('AWS::IAM::Policy').filter(([n]) => !n.startsWith('IntakeFn') && !n.startsWith('TicketFn')).flatMap(([, p]) => p.Properties.PolicyDocument.Statement);
  assert.ok(!others.some(s => /Cards/.test(JSON.stringify(s.Resource)) && [s.Action].flat().some(a => a.startsWith('s3:Get'))));
});

test('the ticket blueprint is the one in aws/src/intake and sits in the same project', () => {
  t.hasResourceProperties('AWS::Bedrock::Blueprint', { BlueprintName: 'nimantran-travel-ticket', Type: 'DOCUMENT', Schema: ticketBlueprintSchema() });
});

test('the ticket reader has the same time, settings and a exact permissions it needs and no place search', () => {
  const [[, fn]] = named('AWS::Lambda::Function', 'TicketFn'), vars = fn.Properties.Environment.Variables;
  assert.equal(fn.Properties.Timeout, 300);
  for (const v of ['TABLE', 'INTAKE_BUCKET', 'INTAKE_PROJECT_ARN', 'INTAKE_PROFILE_ARN']) assert.ok(vars[v], v);
  const actions = named('AWS::IAM::Policy', 'TicketFn').flatMap(([, p]) => p.Properties.PolicyDocument.Statement).flatMap(s => [s.Action].flat()).filter(a => !/^(logs|xray):/.test(a)).sort();
  assert.deepEqual(actions, ['bedrock:GetDataAutomationStatus', 'bedrock:InvokeDataAutomationAsync', 'dynamodb:PutItem', 's3:GetObject', 's3:PutObject']);
});

test('the project asks for plain document text only, which Data Automation requires and the readers never use', () => {
  const [, project] = Object.entries(t.findResources('AWS::Bedrock::DataAutomationProject'))[0];
  assert.deepEqual(project.Properties.StandardOutputConfiguration, { Document: { Extraction: { Granularity: { Types: ['DOCUMENT'] }, BoundingBox: { State: 'DISABLED' } }, GenerativeField: { State: 'DISABLED' }, OutputFormat: { TextFormat: { Types: ['PLAIN_TEXT'] }, AdditionalFileFormat: { State: 'DISABLED' } } } });
});
