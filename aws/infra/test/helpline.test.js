import test from 'node:test';
import assert from 'node:assert/strict';
import { App } from 'aws-cdk-lib';
import { Template, Match } from 'aws-cdk-lib/assertions';
import { Nimantran } from '../lib/stack.js';
import { MODEL, PROFILE, EMBEDDINGS, DIMENSIONS, GROUNDING, RELEVANCE, HELPLINE_PATHS } from '../lib/helpline.js';
import { REGION } from '../lib/region.js';

const t = Template.fromStack(new Nimantran(new App(), 'Nimantran', { env: { account: '111111111111', region: REGION } }));
const all = type => Object.entries(t.findResources(type));
const helplineFn = () => all('AWS::Lambda::Function').find(([n]) => n.startsWith('HelplineFn'));
const statements = prefix => all('AWS::IAM::Policy').filter(([n]) => n.startsWith(prefix)).flatMap(([, p]) => p.Properties.PolicyDocument.Statement);
const actions = s => [s.Action].flat();
const text = v => JSON.stringify(v);

test('host facts live in a private bucket, embedded by Titan into an S3 Vectors index', () => {
  t.resourceCountIs('AWS::S3Vectors::VectorBucket', 1);
  t.hasResourceProperties('AWS::S3Vectors::Index', { DataType: 'float32', Dimension: DIMENSIONS, DistanceMetric: 'cosine', MetadataConfiguration: { NonFilterableMetadataKeys: ['AMAZON_BEDROCK_TEXT', 'AMAZON_BEDROCK_METADATA'] } });
  const [, kb] = all('AWS::Bedrock::KnowledgeBase')[0];
  assert.equal(kb.Properties.StorageConfiguration.Type, 'S3_VECTORS');
  assert.match(text(kb.Properties.StorageConfiguration.S3VectorsConfiguration.IndexArn), /HelplineIndex/);
  assert.match(text(kb.Properties.KnowledgeBaseConfiguration.VectorKnowledgeBaseConfiguration.EmbeddingModelArn), new RegExp(`foundation-model/${EMBEDDINGS.replace(/[.:]/g, '\\$&')}`));
  assert.equal(kb.Properties.KnowledgeBaseConfiguration.VectorKnowledgeBaseConfiguration.EmbeddingModelConfiguration.BedrockEmbeddingModelConfiguration.Dimensions, DIMENSIONS);
  t.hasResourceProperties('AWS::Bedrock::DataSource', { DataDeletionPolicy: 'DELETE', DataSourceConfiguration: { Type: 'S3', S3Configuration: { InclusionPrefixes: ['facts/'] } }, VectorIngestionConfiguration: { ChunkingConfiguration: { ChunkingStrategy: 'NONE' } } });
});

test('the Knowledge Base role reads only the facts and writes only its own index', () => {
  const s = statements('HelplineKnowledgeRole');
  assert.deepEqual(s.flatMap(actions).sort(), ['bedrock:InvokeModel', 's3:GetObject', 's3:ListBucket', 's3vectors:DeleteVectors', 's3vectors:GetIndex', 's3vectors:GetVectors', 's3vectors:PutVectors', 's3vectors:QueryVectors']);
  assert.match(text(s.find(x => actions(x).includes('s3:GetObject')).Resource), /facts\/\*/);
  const [, role] = all('AWS::IAM::Role').find(([n]) => n.startsWith('HelplineKnowledgeRole'));
  assert.deepEqual(role.Properties.AssumeRolePolicyDocument.Statement[0].Principal, { Service: 'bedrock.amazonaws.com' });
  assert.ok(role.Properties.AssumeRolePolicyDocument.Statement[0].Condition.StringEquals['aws:SourceAccount']);
});

test('the guardrail checks grounding and relevance, and blocks phone numbers and emails', () => {
  t.hasResourceProperties('AWS::Bedrock::Guardrail', {
    ContextualGroundingPolicyConfig: { FiltersConfig: [{ Type: 'GROUNDING', Threshold: GROUNDING }, { Type: 'RELEVANCE', Threshold: RELEVANCE }] },
    SensitiveInformationPolicyConfig: { PiiEntitiesConfig: [{ Type: 'PHONE', Action: 'BLOCK' }, { Type: 'EMAIL', Action: 'BLOCK' }] },
  });
  t.resourceCountIs('AWS::Bedrock::GuardrailVersion', 1);
  const env = helplineFn()[1].Properties.Environment.Variables;
  assert.match(text(env.HELPLINE_GUARDRAIL_VERSION), /HelplineGuardrailVersion/); assert.equal(env.HELPLINE_MODEL_ID, PROFILE);
});

test('the helpline function may call only Nova 2 Lite, its guardrail and its own Knowledge Base', () => {
  const s = statements('HelplineFn'), bedrock = s.filter(x => actions(x).some(a => a.startsWith('bedrock:')));
  assert.deepEqual(bedrock.flatMap(actions).sort(), ['bedrock:ApplyGuardrail', 'bedrock:InvokeModel', 'bedrock:Retrieve', 'bedrock:StartIngestionJob']);
  const invoke = text(bedrock.find(x => actions(x).includes('bedrock:InvokeModel')).Resource);
  assert.match(invoke, new RegExp(`inference-profile/${PROFILE.replace(/[.:]/g, '\\$&')}`));
  assert.equal(PROFILE, 'global.' + MODEL);
  for (const region of [REGION, '']) assert.ok(invoke.includes(`:bedrock:${region}::foundation-model/${MODEL}`), region || 'global');
  assert.ok(!invoke.includes('*'), 'no wildcard model');
  assert.match(text(bedrock.find(x => actions(x).includes('bedrock:Retrieve')).Resource), /HelplineKnowledge/);
  assert.match(text(s.find(x => actions(x).includes('events:PutEvents')).Resource), /event-bus\/default/);
  assert.match(text(s.find(x => actions(x).includes('s3:PutObject')).Resource), /facts\/\*/);
});

test('the helpline is traced with the OpenTelemetry layer and Transaction Search', () => {
  const [, f] = helplineFn();
  assert.match(text(f.Properties.Layers), /:lambda:ap-southeast-2:615299751070:layer:AWSOpenTelemetryDistroJs:16/);
  assert.deepEqual(f.Properties.TracingConfig, { Mode: 'Active' });
  assert.equal(f.Properties.Environment.Variables.AWS_LAMBDA_EXEC_WRAPPER, '/opt/otel-instrument');
  assert.match(text(all('AWS::IAM::Role').find(([n]) => n.startsWith('HelplineFn'))[1].Properties.ManagedPolicyArns), /CloudWatchLambdaApplicationSignalsExecutionRolePolicy/);
  t.resourceCountIs('AWS::XRay::TransactionSearchConfig', 0);
  assert.match(text(all('AWS::Logs::ResourcePolicy')[0][1].Properties.PolicyDocument), /xray\.amazonaws\.com.*aws\/spans/);
  const custom = name => all('Custom::AWS').find(([n]) => n.startsWith(name))[1];
  const destination = custom('TransactionSearch'), indexing = custom('TransactionSearchIndexing');
  assert.match(text(destination.Properties.Create), /UpdateTraceSegmentDestination.*CloudWatchLogs/);
  assert.match(text(indexing.Properties.Create), /UpdateIndexingRules.*DesiredSamplingPercentage[^0-9]+1\b/);
  for (const r of [destination, indexing]) assert.ok(!r.Properties.Delete, 'removing the stack leaves the account-wide setting alone');
  assert.ok([destination.DependsOn].flat().some(d => d.startsWith('TraceSpansPolicy')));
  assert.ok([indexing.DependsOn].flat().some(d => d.startsWith('TransactionSearch')));
  t.resourceCountIs('AWS::ApplicationSignals::Discovery', 1);
});

test('helpline paths go to the helpline function; everything else still goes to the API', () => {
  const routes = all('AWS::ApiGatewayV2::Route').map(([, r]) => r.Properties.RouteKey);
  for (const path of HELPLINE_PATHS) for (const method of ['GET', 'POST']) assert.ok(routes.includes(`${method} ${path}`), `${method} ${path}`);
  assert.ok(routes.includes('ANY /api/{proxy+}'));
  const api = all('AWS::Lambda::Function').find(([n]) => n.startsWith('ApiFn'))[1];
  assert.equal(api.Properties.Environment.Variables.HELPLINE, 'on');
  t.hasResourceProperties('AWS::CloudWatch::Alarm', { AlarmDescription: Match.stringLikeRegexp('helpline') });
});
