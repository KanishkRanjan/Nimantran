export const REGION = 'ap-southeast-2';
export const ZONE_IDS = ['apse2-az1', 'apse2-az3'];
export const CLOUDFRONT_ORIGIN_FACING = 'pl-b8a742d1';
export const OTEL_LAYER_VERSION = 16, OTEL_LAYER_ACCOUNT = '615299751070';

export const TEXT_MODEL = 'amazon.nova-2-lite-v1:0', TEXT_PROFILE = 'global.' + TEXT_MODEL;
export const DATA_AUTOMATION_PROFILE = 'apac.data-automation-v1';
export const DATA_AUTOMATION_REGIONS = ['ap-northeast-1', 'ap-northeast-2', 'ap-northeast-3', 'ap-south-1', 'ap-south-2', 'ap-southeast-1', 'ap-southeast-2', 'ap-southeast-4'];
export const VOICE_MODEL = 'amazon.nova-2-5-sonic', VOICE_REGION = 'ap-northeast-1';

export const textModelResources = stack => [
  stack.formatArn({ service: 'bedrock', resource: 'inference-profile', resourceName: TEXT_PROFILE }),
  stack.formatArn({ service: 'bedrock', account: '', resource: 'foundation-model', resourceName: TEXT_MODEL }),
  stack.formatArn({ service: 'bedrock', region: '', account: '', resource: 'foundation-model', resourceName: TEXT_MODEL })
];
export const otelLayer = stack => `arn:${stack.partition}:lambda:${stack.region}:${OTEL_LAYER_ACCOUNT}:layer:AWSOpenTelemetryDistroJs:${OTEL_LAYER_VERSION}`;
