import { Duration } from 'aws-cdk-lib';
import * as events from 'aws-cdk-lib/aws-events';
import * as targets from 'aws-cdk-lib/aws-events-targets';
import { READ } from './stack.js';

export const NEWS_BASE_MODEL = 'amazon.nova-2-lite-v1:0', NEWS_MODEL = 'us.' + NEWS_BASE_MODEL, NEWS_MODEL_REGIONS = ['us-east-1', 'us-east-2', 'us-west-2'], NEWS_EVERY_MINUTES = 30;

export function addNews(stack, { fn, can }) {
  const { table } = stack;
  const news = stack.news = fn('NewsFn', 'news/handler.js', { timeout: 300, memory: 512, env: { NEWS_MODEL_ID: NEWS_MODEL } });
  can(news, [...READ, 'dynamodb:Scan', 'dynamodb:PutItem', 'dynamodb:UpdateItem'], table.tableArn);
  can(news, ['bedrock:InvokeModel'], stack.formatArn({ service: 'bedrock', resource: 'inference-profile', resourceName: NEWS_MODEL }), ...NEWS_MODEL_REGIONS.map(region => stack.formatArn({ service: 'bedrock', region, account: '', resource: 'foundation-model', resourceName: NEWS_BASE_MODEL })));
  can(news, ['events:PutEvents'], stack.formatArn({ service: 'events', resource: 'event-bus', resourceName: 'default' }));
  new events.Rule(stack, 'NewsSchedule', { description: 'Pull and sort travel news', schedule: events.Schedule.rate(Duration.minutes(NEWS_EVERY_MINUTES)), targets: [new targets.LambdaFunction(news, { retryAttempts: 1, maxEventAge: Duration.minutes(NEWS_EVERY_MINUTES) })] });
  stack.alarm('NewsFailedAlarm', news.metricErrors({ period: Duration.hours(1) }), 'News watch failed to run. Stories may be missing.', 2);
}
