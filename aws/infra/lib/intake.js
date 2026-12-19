import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CfnOutput, Duration } from 'aws-cdk-lib';
import * as bedrock from 'aws-cdk-lib/aws-bedrock';
import { ROOT } from './pages.js';

export const KEEP_CARD_DAYS = 90, KEEP_RESULT_DAYS = 1, READ_SECONDS = 300;
export const PROFILE = 'us.data-automation-v1', PROFILE_REGIONS = ['us-east-1', 'us-east-2', 'us-west-1', 'us-west-2'];
export const blueprintSchema = () => JSON.parse(readFileSync(join(ROOT, 'aws/src/intake/blueprint.json'), 'utf8'));

export function addIntake(stack, { bucket, fn, can }) {
  const name = stack.stackName.toLowerCase();
  const cards = bucket('Cards', { lifecycleRules: [
    { prefix: 'cards/', expiration: Duration.days(KEEP_CARD_DAYS), abortIncompleteMultipartUploadAfter: Duration.days(1) },
    { prefix: 'bda/', expiration: Duration.days(KEEP_RESULT_DAYS) }
  ] });

  const blueprint = new bedrock.CfnBlueprint(stack, 'InviteBlueprint', { blueprintName: `${name}-invite-card`, type: 'DOCUMENT', schema: blueprintSchema() });
  const project = new bedrock.CfnDataAutomationProject(stack, 'InviteProject', {
    projectName: `${name}-invite-cards`, projectDescription: 'Reads forwarded invitation cards: event, venue and sessions',
    customOutputConfiguration: { blueprints: [{ blueprintArn: blueprint.attrBlueprintArn, blueprintStage: 'LIVE' }] },
    overrideConfiguration: { modalityRouting: { jpeg: 'DOCUMENT', png: 'DOCUMENT' } }
  });

  const profile = region => stack.formatArn({ service: 'bedrock', region, resource: 'data-automation-profile', resourceName: PROFILE });
  const read = fn('IntakeFn', 'intake/invite.js', { timeout: READ_SECONDS, memory: 512, env: { INTAKE_BUCKET: cards.bucketName, INTAKE_PROJECT_ARN: project.attrProjectArn, INTAKE_PROFILE_ARN: profile(stack.region) } });
  can(read, ['dynamodb:PutItem'], stack.table.tableArn);
  can(read, ['s3:GetObject'], cards.arnForObjects('cards/*'), cards.arnForObjects('bda/*'));
  can(read, ['s3:PutObject'], cards.arnForObjects('bda/*'));
  can(read, ['bedrock:InvokeDataAutomationAsync'], project.attrProjectArn, ...PROFILE_REGIONS.map(profile));
  can(read, ['bedrock:GetDataAutomationStatus'], stack.formatArn({ service: 'bedrock', resource: 'data-automation-invocation', resourceName: '*' }));
  can(read, ['geo-places:SearchText'], stack.formatArn({ service: 'geo-places', account: '', resource: 'provider', resourceName: 'default' }));
  can(read, ['geo-routes:CalculateRoutes'], stack.formatArn({ service: 'geo-routes', account: '', resource: 'provider', resourceName: 'default' }));

  stack.intake = { bucket: cards, read, project };
  new CfnOutput(stack, 'IntakeBucket', { value: cards.bucketName });
  new CfnOutput(stack, 'IntakeFunction', { value: read.functionName });
}
