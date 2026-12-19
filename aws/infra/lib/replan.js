import { Duration } from 'aws-cdk-lib';
import * as events from 'aws-cdk-lib/aws-events';
import * as targets from 'aws-cdk-lib/aws-events-targets';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import { DynamoEventSource } from 'aws-cdk-lib/aws-lambda-event-sources';
import { ArnFormat } from 'aws-cdk-lib';
import { READ } from './stack.js';

export const REPLAN_TRIGGERS = ['radar.planb', 'news.match', 'replan.simulated'];
export const REPLAN_SOURCES = ['nimantran.radar', 'nimantran.news', 'nimantran.flow'];
const WRITE = ['dynamodb:PutItem', 'dynamodb:DeleteItem', 'dynamodb:UpdateItem', 'dynamodb:ConditionCheckItem'];

export function addReplan(stack, { fn, can, stream }) {
  const { table } = stack;
  const replan = fn('ReplanFn', 'flow/replan.js', { timeout: 30 });
  const defaultBus = stack.formatArn({ service: 'events', resource: 'event-bus', resourceName: 'default', arnFormat: ArnFormat.SLASH_RESOURCE_NAME });
  can(replan, [...READ, ...WRITE], table.tableArn);
  can(replan, ['events:PutEvents'], defaultBus);
  new events.Rule(stack, 'ReplanTriggers', {
    description: 'A disruption starts a re-plan draft; the hosts still approve it',
    eventPattern: { source: REPLAN_SOURCES, detailType: REPLAN_TRIGGERS },
    targets: [new targets.LambdaFunction(replan, { retryAttempts: 2, maxEventAge: Duration.hours(1) })]
  });
  replan.addEventSource(stream([lambda.FilterCriteria.filter({ eventName: ['INSERT'], dynamodb: { Keys: { sk: { S: lambda.FilterRule.beginsWith('OUT#') } } } })], { retryAttempts: 100, maxRecordAge: Duration.hours(6) }));
  return replan;
}
