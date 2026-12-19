import { Duration } from 'aws-cdk-lib';
import * as location from 'aws-cdk-lib/aws-location';
import * as events from 'aws-cdk-lib/aws-events';
import * as targets from 'aws-cdk-lib/aws-events-targets';
import { READ } from './stack.js';

export const POSITION_ACTIONS = ['geo:BatchUpdateDevicePosition', 'geo:BatchDeleteDevicePositionHistory'];
export const FENCE_ACTIONS = ['geo:BatchPutGeofence', 'geo:BatchDeleteGeofence'];
export const GEOFENCE_EVENT = 'Location Geofence Event';
const LATE_AFTER = Duration.minutes(15);

export function addArrivals(stack, { fn, can }) {
  const { table, api } = stack;
  const fences = new location.CfnGeofenceCollection(stack, 'VenueFences', { collectionName: `${stack.stackName}-venues`, description: 'A circle around each gate the hosts mark' });
  const tracker = new location.CfnTracker(stack, 'GuestTracker', { trackerName: `${stack.stackName}-guests`, description: 'Guests who agreed to share where they are, on travel days only', positionFiltering: 'TimeBased' });
  const link = new location.CfnTrackerConsumer(stack, 'GuestTrackerFences', { trackerName: tracker.trackerName, consumerArn: fences.attrArn });
  link.addDependency(tracker);

  const bus = stack.formatArn({ service: 'events', resource: 'event-bus', resourceName: 'default' });
  api.addEnvironment('TRACKER', tracker.trackerName); api.addEnvironment('FENCES', fences.collectionName);
  can(api, POSITION_ACTIONS, tracker.attrArn);
  can(api, FENCE_ACTIONS, fences.attrArn);
  can(api, ['events:PutEvents'], bus);

  const arrival = fn('ArrivalFn', 'maps/arrivals.js', { timeout: 20, env: { TRACKER: tracker.trackerName, FENCES: fences.collectionName } });
  can(arrival, [...READ, 'dynamodb:PutItem', 'dynamodb:UpdateItem'], table.tableArn);
  can(arrival, ['geo:BatchDeleteDevicePositionHistory'], tracker.attrArn);
  can(arrival, ['events:PutEvents'], bus);
  new events.Rule(stack, 'GuestEntersGate', {
    description: 'A guest crossing into a gate geofence marks them arrived',
    eventPattern: { source: ['aws.geo'], detailType: [GEOFENCE_EVENT], resources: [fences.attrArn], detail: { EventType: ['ENTER'] } },
    targets: [new targets.LambdaFunction(arrival, { retryAttempts: 4, maxEventAge: LATE_AFTER })],
  });
  stack.alarm('ArrivalErrorAlarm', arrival.metricErrors({ period: Duration.minutes(5) }), 'Arrivals at the gate are not being recorded. Guests can still tap “We’ve reached”.', 1);
}
