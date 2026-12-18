import { Duration, RemovalPolicy, CfnOutput } from 'aws-cdk-lib';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as events from 'aws-cdk-lib/aws-events';
import * as targets from 'aws-cdk-lib/aws-events-targets';

export const PULL_MINUTES = 30;
export const RISK_PREFIXES = ['history/*', 'alerts/*', 'notices/*'];

export function addRisk(stack, { fn, can }) {
  const bucket = new s3.Bucket(stack, 'RiskData', { blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL, encryption: s3.BucketEncryption.S3_MANAGED, objectOwnership: s3.ObjectOwnership.BUCKET_OWNER_ENFORCED, enforceSSL: true, removalPolicy: RemovalPolicy.DESTROY, autoDeleteObjects: true });
  const env = { RISK_BUCKET: bucket.bucketName };

  const pull = fn('RiskPullFn', 'risk/pull.js', { timeout: 60, env });
  can(pull, ['s3:PutObject'], bucket.arnForObjects('alerts/*'));
  new events.Rule(stack, 'RiskPullSchedule', { description: 'Pull live weather alerts for Safar Kundli', schedule: events.Schedule.rate(Duration.minutes(PULL_MINUTES)), targets: [new targets.LambdaFunction(pull, { retryAttempts: 0 })] });
  stack.alarm('RiskPullAlarm', pull.metricErrors({ period: Duration.hours(1) }), 'Live weather alerts have not been pulled for an hour. Risk scores fall back to history.', 2);

  stack.api.addEnvironment('RISK_BUCKET', bucket.bucketName);
  can(stack.api, ['s3:GetObject'], ...RISK_PREFIXES.map(p => bucket.arnForObjects(p)));
  new CfnOutput(stack, 'RiskBucketName', { value: bucket.bucketName });
  return { bucket, pull };
}
