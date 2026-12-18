import { Duration } from 'aws-cdk-lib';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as apigw from 'aws-cdk-lib/aws-apigatewayv2';
import * as events from 'aws-cdk-lib/aws-events';
import * as targets from 'aws-cdk-lib/aws-events-targets';
import * as cf from 'aws-cdk-lib/aws-cloudfront';
import * as origins from 'aws-cdk-lib/aws-cloudfront-origins';
import { WebSocketLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import { DynamoEventSource } from 'aws-cdk-lib/aws-lambda-event-sources';
import { READ } from './stack.js';

export const LIVE_PATH = 'live';
export const BOOK_ITEMS = ['META', 'G#', 'R#', 'O#'];
const STALE_AFTER = Duration.minutes(5);

export function addUi(stack, { fn, can, live }) {
  const { table, api, cdn } = stack;
  const connect = fn('LiveConnectFn', 'live/connect.js', { timeout: 10 });
  can(connect, [...READ, 'dynamodb:PutItem'], table.tableArn);

  const socket = new apigw.WebSocketApi(stack, 'Live', { description: 'Nimantran live updates', connectRouteOptions: { integration: new WebSocketLambdaIntegration('LiveConnect', connect) } });
  const stage = new apigw.WebSocketStage(stack, 'LiveStage', { webSocketApi: socket, stageName: LIVE_PATH, autoDeploy: true });

  const fanout = fn('LiveFn', 'live/fanout.js', { timeout: 30, env: { LIVE_ENDPOINT: stage.callbackUrl } });
  can(fanout, ['dynamodb:Query', 'dynamodb:DeleteItem'], table.tableArn);
  can(fanout, ['execute-api:ManageConnections'], stack.formatArn({ service: 'execute-api', resource: socket.apiId, resourceName: `${LIVE_PATH}/POST/@connections/*` }));

  const changed = prefix => lambda.FilterCriteria.filter({ dynamodb: { Keys: { sk: { S: lambda.FilterRule.beginsWith(prefix) } } } });
  fanout.addEventSource(new DynamoEventSource(table, {
    startingPosition: lambda.StartingPosition.LATEST, filters: BOOK_ITEMS.map(changed), batchSize: 100, maxBatchingWindow: Duration.seconds(1),
    retryAttempts: 2, maxRecordAge: STALE_AFTER, bisectBatchOnError: true, reportBatchItemFailures: true,
  }));
  new events.Rule(stack, 'LaneEventsToLive', { description: 'Every lane event reaches the hosts watching that event', eventPattern: { source: events.Match.prefix('nimantran.') }, targets: [new targets.LambdaFunction(fanout, { retryAttempts: 2, maxEventAge: STALE_AFTER })] });

  api.addEnvironment('LIVE', 'on');
  cdn.addBehavior(`/${LIVE_PATH}`, new origins.HttpOrigin(`${socket.apiId}.execute-api.${stack.region}.${stack.urlSuffix}`, { protocolPolicy: cf.OriginProtocolPolicy.HTTPS_ONLY }), { ...live, originRequestPolicy: cf.OriginRequestPolicy.ALL_VIEWER_EXCEPT_HOST_HEADER });
  stack.alarm('LiveErrorAlarm', fanout.metricErrors({ period: Duration.minutes(5) }), 'Live updates are failing: pages still work, but need a refresh.', 3);
}
