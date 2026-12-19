import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CfnOutput, Duration } from 'aws-cdk-lib';
import * as bedrock from 'aws-cdk-lib/aws-bedrock';
import { ROOT } from './pages.js';
import { DATA_AUTOMATION_PROFILE, DATA_AUTOMATION_REGIONS } from './region.js';

export const KEEP_CARD_DAYS = 90, KEEP_RESULT_DAYS = 1, READ_SECONDS = 300;
export const PLAIN_TEXT_ONLY = {
  extraction: { granularity: { types: ['DOCUMENT'] }, boundingBox: { state: 'DISABLED' } },
  generativeField: { state: 'DISABLED' },
  outputFormat: { textFormat: { types: ['PLAIN_TEXT'] }, additionalFileFormat: { state: 'DISABLED' } }
};
export const PROFILE = DATA_AUTOMATION_PROFILE, PROFILE_REGIONS = DATA_AUTOMATION_REGIONS;
export const blueprintSchema = () => JSON.parse(readFileSync(join(ROOT, 'aws/src/intake/blueprint.json'), 'utf8'));

export const ticketBlueprintSchema = () => JSON.parse(readFileSync(join(ROOT, 'aws/src/intake/ticket-blueprint.json'), 'utf8'));

export function addIntake(stack, { bucket, fn, can }) {
  const name = stack.stackName.toLowerCase();
  const cards = bucket('Cards', { lifecycleRules: [
    { prefix: 'cards/', expiration: Duration.days(KEEP_CARD_DAYS), abortIncompleteMultipartUploadAfter: Duration.days(1) },
    { prefix: 'bda/', expiration: Duration.days(KEEP_RESULT_DAYS) }
  ] });

  const blueprint = new bedrock.CfnBlueprint(stack, 'InviteBlueprint', { blueprintName: `${name}-invite-card`, type: 'DOCUMENT', schema: blueprintSchema() });
  const ticketBlueprint = new bedrock.CfnBlueprint(stack, 'TicketBlueprint', { blueprintName: `${name}-travel-ticket`, type: 'DOCUMENT', schema: ticketBlueprintSchema() });
  const project = new bedrock.CfnDataAutomationProject(stack, 'InviteProject', {
    projectName: `${name}-invite-cards`, projectDescription: 'Reads forwarded invitation cards and travel tickets',
    standardOutputConfiguration: { document: PLAIN_TEXT_ONLY },
    customOutputConfiguration: { blueprints: [blueprint, ticketBlueprint].map(b => ({ blueprintArn: b.attrBlueprintArn, blueprintStage: 'LIVE' })) },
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

  const ticket = fn('TicketFn', 'intake/ticket.js', { timeout: READ_SECONDS, memory: 512, env: { INTAKE_BUCKET: cards.bucketName, INTAKE_PROJECT_ARN: project.attrProjectArn, INTAKE_PROFILE_ARN: profile(stack.region) } });
  can(ticket, ['dynamodb:PutItem'], stack.table.tableArn);
  can(ticket, ['s3:GetObject'], cards.arnForObjects('cards/*'), cards.arnForObjects('bda/*'));
  can(ticket, ['s3:PutObject'], cards.arnForObjects('bda/*'));
  can(ticket, ['bedrock:InvokeDataAutomationAsync'], project.attrProjectArn, ...PROFILE_REGIONS.map(profile));
  can(ticket, ['bedrock:GetDataAutomationStatus'], stack.formatArn({ service: 'bedrock', resource: 'data-automation-invocation', resourceName: '*' }));

  stack.intake = { bucket: cards, read, ticket, project };
  new CfnOutput(stack, 'IntakeBucket', { value: cards.bucketName });
  new CfnOutput(stack, 'IntakeFunction', { value: read.functionName });
  new CfnOutput(stack, 'TicketFunction', { value: ticket.functionName });
}
