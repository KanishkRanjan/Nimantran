import { RemovalPolicy, ArnFormat } from 'aws-cdk-lib';
import * as iam from 'aws-cdk-lib/aws-iam';
import { ScheduleGroup } from 'aws-cdk-lib/aws-scheduler';
import { READ } from './stack.js';

export const RADAR_GROUP = 'nimantran-radar';

export function addRadar(stack, { fn, can }) {
  const { table } = stack;
  const group = new ScheduleGroup(stack, 'RadarSchedules', { scheduleGroupName: RADAR_GROUP, removalPolicy: RemovalPolicy.DESTROY });
  const radar = fn('RadarFn', 'radar/radar.js', { timeout: 20, env: { RADAR_GROUP: group.scheduleGroupName } });
  const caller = new iam.Role(stack, 'RadarSchedulerRole', {
    description: 'EventBridge Scheduler invokes the booking radar and nothing else',
    assumedBy: new iam.ServicePrincipal('scheduler.amazonaws.com', { conditions: { StringEquals: { 'aws:SourceAccount': stack.account } } })
  });
  caller.addToPolicy(new iam.PolicyStatement({ actions: ['lambda:InvokeFunction'], resources: [radar.functionArn] }));
  radar.addEnvironment('RADAR_ROLE_ARN', caller.roleArn);

  const schedules = stack.formatArn({ service: 'scheduler', resource: 'schedule', resourceName: `${RADAR_GROUP}/*`, arnFormat: ArnFormat.SLASH_RESOURCE_NAME });
  const defaultBus = stack.formatArn({ service: 'events', resource: 'event-bus', resourceName: 'default', arnFormat: ArnFormat.SLASH_RESOURCE_NAME });
  can(radar, ['scheduler:CreateSchedule'], schedules);
  radar.addToRolePolicy(new iam.PolicyStatement({ actions: ['iam:PassRole'], resources: [caller.roleArn], conditions: { StringEquals: { 'iam:PassedToService': 'scheduler.amazonaws.com' } } }));
  can(radar, ['events:PutEvents'], defaultBus);
  can(radar, [...READ, 'dynamodb:UpdateItem'], table.tableArn);
  return radar;
}
