import { ArnFormat, Duration, RemovalPolicy } from 'aws-cdk-lib';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as logs from 'aws-cdk-lib/aws-logs';
import * as apigw from 'aws-cdk-lib/aws-apigatewayv2';
import * as bedrock from 'aws-cdk-lib/aws-bedrock';
import * as vectors from 'aws-cdk-lib/aws-s3vectors';
import * as cr from 'aws-cdk-lib/custom-resources';
import * as signals from 'aws-cdk-lib/aws-applicationsignals';
import { HttpLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import { READ } from './stack.js';
import { TEXT_MODEL, TEXT_PROFILE, textModelResources, otelLayer } from './region.js';

export const MODEL = TEXT_MODEL, PROFILE = TEXT_PROFILE;
export const EMBEDDINGS = 'amazon.titan-embed-text-v2:0', DIMENSIONS = 1024;
export const GROUNDING = 0.75, RELEVANCE = 0.5, TRACE_PERCENT = 1, ACCOUNT_SETTING_BUSY = 'InvalidRequestException';
export const HELPLINE_PATHS = ['/api/e/{id}/helpline', '/api/g/{id}/helpline'];
const BEDROCK_TEXT_KEYS = ['AMAZON_BEDROCK_TEXT', 'AMAZON_BEDROCK_METADATA'];
const BLOCKED = 'I’m not sure about that, so I’ve asked the family to get back to you.';

export function addHelpline(stack, { fn, can }) {
  const { table, api, http, originSecret } = stack, DESTROY = RemovalPolicy.DESTROY;

  const facts = new s3.Bucket(stack, 'HelplineFacts', { blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL, encryption: s3.BucketEncryption.S3_MANAGED, objectOwnership: s3.ObjectOwnership.BUCKET_OWNER_ENFORCED, enforceSSL: true, removalPolicy: DESTROY, autoDeleteObjects: true });
  const store = new vectors.CfnVectorBucket(stack, 'HelplineVectors', {});
  const index = new vectors.CfnIndex(stack, 'HelplineIndex', { vectorBucketArn: store.attrVectorBucketArn, indexName: 'facts', dataType: 'float32', dimension: DIMENSIONS, distanceMetric: 'cosine', metadataConfiguration: { nonFilterableMetadataKeys: BEDROCK_TEXT_KEYS } });
  store.applyRemovalPolicy(DESTROY); index.applyRemovalPolicy(DESTROY);

  const embeddings = stack.formatArn({ service: 'bedrock', account: '', resource: 'foundation-model', resourceName: EMBEDDINGS });
  const kbRole = new iam.Role(stack, 'HelplineKnowledgeRole', { assumedBy: new iam.ServicePrincipal('bedrock.amazonaws.com', { conditions: { StringEquals: { 'aws:SourceAccount': stack.account } } }) });
  kbRole.addToPolicy(new iam.PolicyStatement({ actions: ['bedrock:InvokeModel'], resources: [embeddings] }));
  kbRole.addToPolicy(new iam.PolicyStatement({ actions: ['s3:ListBucket'], resources: [facts.bucketArn], conditions: { StringLike: { 's3:prefix': 'facts/*' } } }));
  kbRole.addToPolicy(new iam.PolicyStatement({ actions: ['s3:GetObject'], resources: [facts.arnForObjects('facts/*')] }));
  kbRole.addToPolicy(new iam.PolicyStatement({ actions: ['s3vectors:PutVectors', 's3vectors:GetVectors', 's3vectors:DeleteVectors', 's3vectors:QueryVectors', 's3vectors:GetIndex'], resources: [index.attrIndexArn] }));

  const kb = new bedrock.CfnKnowledgeBase(stack, 'HelplineKnowledge', {
    name: `${stack.stackName}-helpline`, description: 'Facts the hosts wrote for the guest helpline, one event per metadata filter', roleArn: kbRole.roleArn,
    knowledgeBaseConfiguration: { type: 'VECTOR', vectorKnowledgeBaseConfiguration: { embeddingModelArn: embeddings, embeddingModelConfiguration: { bedrockEmbeddingModelConfiguration: { dimensions: DIMENSIONS, embeddingDataType: 'FLOAT32' } } } },
    storageConfiguration: { type: 'S3_VECTORS', s3VectorsConfiguration: { indexArn: index.attrIndexArn } },
  });
  kb.node.addDependency(kbRole);
  const source = new bedrock.CfnDataSource(stack, 'HelplineFactsSource', {
    knowledgeBaseId: kb.attrKnowledgeBaseId, name: 'host-facts', dataDeletionPolicy: 'DELETE',
    dataSourceConfiguration: { type: 'S3', s3Configuration: { bucketArn: facts.bucketArn, inclusionPrefixes: ['facts/'] } },
    vectorIngestionConfiguration: { chunkingConfiguration: { chunkingStrategy: 'NONE' } },
  });

  const guardrail = new bedrock.CfnGuardrail(stack, 'HelplineGuardrail', {
    name: `${stack.stackName}-helpline`, description: 'Every helpline answer must rest on the event’s own facts, and never carry a phone number or email', blockedInputMessaging: BLOCKED, blockedOutputsMessaging: BLOCKED,
    contextualGroundingPolicyConfig: { filtersConfig: [{ type: 'GROUNDING', threshold: GROUNDING }, { type: 'RELEVANCE', threshold: RELEVANCE }] },
    sensitiveInformationPolicyConfig: { piiEntitiesConfig: ['PHONE', 'EMAIL'].map(type => ({ type, action: 'BLOCK' })) },
  });
  const version = new bedrock.CfnGuardrailVersion(stack, 'HelplineGuardrailVersion', { guardrailIdentifier: guardrail.attrGuardrailId, description: 'Grounding 0.75, relevance 0.5, no phone or email' });

  const helpline = fn('HelplineFn', 'helpline/handler.js', { timeout: 25, memory: 512, env: {
    HELPLINE_MODEL_ID: PROFILE, HELPLINE_KB_ID: kb.attrKnowledgeBaseId, HELPLINE_KB_SOURCE_ID: source.attrDataSourceId, HELPLINE_FACTS_BUCKET: facts.bucketName,
    HELPLINE_GUARDRAIL_ID: guardrail.attrGuardrailId, HELPLINE_GUARDRAIL_VERSION: version.attrVersion, ORIGIN_SECRET: originSecret.secretValue.unsafeUnwrap(),
    AWS_LAMBDA_EXEC_WRAPPER: '/opt/otel-instrument', OTEL_SERVICE_NAME: 'nimantran-helpline',
  } });
  helpline.addLayers(lambda.LayerVersion.fromLayerVersionArn(stack, 'OtelLayer', otelLayer(stack)));
  helpline.node.defaultChild.tracingConfig = { mode: 'Active' };
  helpline.role.addManagedPolicy(iam.ManagedPolicy.fromAwsManagedPolicyName('CloudWatchLambdaApplicationSignalsExecutionRolePolicy'));
  helpline.role.addManagedPolicy(iam.ManagedPolicy.fromAwsManagedPolicyName('AWSXRayDaemonWriteAccess'));

  can(helpline, [...READ, 'dynamodb:PutItem', 'dynamodb:UpdateItem', 'dynamodb:DeleteItem'], table.tableArn);
  can(helpline, ['s3:PutObject', 's3:DeleteObject'], facts.arnForObjects('facts/*'));
  can(helpline, ['bedrock:Retrieve', 'bedrock:StartIngestionJob'], kb.attrKnowledgeBaseArn);
  can(helpline, ['bedrock:ApplyGuardrail'], guardrail.attrGuardrailArn);
  can(helpline, ['bedrock:InvokeModel'], ...textModelResources(stack));
  can(helpline, ['events:PutEvents'], stack.formatArn({ service: 'events', resource: 'event-bus', resourceName: 'default' }));

  const integration = new HttpLambdaIntegration('HelplineIntegration', helpline);
  for (const path of HELPLINE_PATHS) http.addRoutes({ path, methods: [apigw.HttpMethod.GET, apigw.HttpMethod.POST], integration });
  api.addEnvironment('HELPLINE', 'on');
  addTransactionSearch(stack);
  stack.alarm('HelplineErrorAlarm', helpline.metricErrors({ period: Duration.minutes(5) }), 'The guest helpline is failing: guests get “ring the family” instead of an answer.', 3);
  return { helpline, kb, guardrail, facts };
}

function addTransactionSearch(stack) {
  const logGroup = name => stack.formatArn({ service: 'logs', resource: 'log-group', resourceName: name + ':*', arnFormat: ArnFormat.COLON_RESOURCE_NAME });
  const policy = new logs.CfnResourcePolicy(stack, 'TraceSpansPolicy', { policyName: `${stack.stackName}-transaction-search`, policyDocument: JSON.stringify({
    Version: '2012-10-17', Statement: [{ Sid: 'TransactionSearchXRayAccess', Effect: 'Allow', Principal: { Service: 'xray.amazonaws.com' }, Action: 'logs:PutLogEvents',
      Resource: [logGroup('aws/spans'), logGroup('/aws/application-signals/data')],
      Condition: { ArnLike: { 'aws:SourceArn': stack.formatArn({ service: 'xray', resource: '*' }) }, StringEquals: { 'aws:SourceAccount': stack.account } } }],
  }) });
  const xrayCall = (action, parameters) => ({ service: 'XRay', action, parameters, physicalResourceId: cr.PhysicalResourceId.of(`transaction-search-${action}`), ignoreErrorCodesMatching: ACCOUNT_SETTING_BUSY });
  const allow = action => cr.AwsCustomResourcePolicy.fromStatements([new iam.PolicyStatement({ actions: [`xray:${action}`], resources: ['*'] })]);
  const destination = new cr.AwsCustomResource(stack, 'TransactionSearch', { onUpdate: xrayCall('UpdateTraceSegmentDestination', { Destination: 'CloudWatchLogs' }), policy: allow('UpdateTraceSegmentDestination'), installLatestAwsSdk: false });
  destination.node.addDependency(policy);
  const indexing = new cr.AwsCustomResource(stack, 'TransactionSearchIndexing', { onUpdate: xrayCall('UpdateIndexingRules', { Name: 'Default', Rule: { Probabilistic: { DesiredSamplingPercentage: TRACE_PERCENT } } }), policy: allow('UpdateIndexingRules'), installLatestAwsSdk: false });
  indexing.node.addDependency(destination);
  new signals.CfnDiscovery(stack, 'ApplicationSignals', {});
}
