import { Duration, RemovalPolicy } from 'aws-cdk-lib';
import * as sns from 'aws-cdk-lib/aws-sns';
import * as sqs from 'aws-cdk-lib/aws-sqs';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as cr from 'aws-cdk-lib/custom-resources';
import { LambdaSubscription } from 'aws-cdk-lib/aws-sns-subscriptions';
import { LogGroup, RetentionDays } from 'aws-cdk-lib/aws-logs';

export const WABA_ID = /^waba-[0-9a-f]{32}$/, PHONE_ID = /^phone-number-id-[0-9a-f]{32}$/, NUMBER = /^[1-9][0-9]{7,14}$/;

export function addWhatsApp(stack, { can, helpline: { helpline }, phone, waba, number }) {
  if (!PHONE_ID.test(phone) || !WABA_ID.test(waba) || !NUMBER.test(number)) throw new Error('WhatsApp needs -c whatsappPhone=phone-number-id-…, -c whatsappWaba=waba-… and -c whatsappNumber=<country code and number, digits only>');
  const DESTROY = RemovalPolicy.DESTROY, arnOf = (resource, id, prefix) => stack.formatArn({ service: 'social-messaging', resource, resourceName: id.slice(prefix.length) });
  const wabaArn = arnOf('waba', waba, 'waba-'), phoneArn = arnOf('phone-number-id', phone, 'phone-number-id-');

  const topic = new sns.Topic(stack, 'WhatsAppInbound', { displayName: 'WhatsApp messages to the guest helpline', enforceSSL: true });
  const dead = new sqs.Queue(stack, 'WhatsAppDead', { encryption: sqs.QueueEncryption.SQS_MANAGED, enforceSSL: true, retentionPeriod: Duration.days(14), removalPolicy: DESTROY });
  topic.addSubscription(new LambdaSubscription(helpline, { deadLetterQueue: dead }));

  const publisher = new iam.Role(stack, 'WhatsAppPublisher', { description: 'Lets End User Messaging Social publish WhatsApp events to the helpline topic', assumedBy: new iam.ServicePrincipal('social-messaging.amazonaws.com', { conditions: { StringEquals: { 'aws:SourceAccount': stack.account } } }) });
  topic.grantPublish(publisher);
  const destination = events => ({ service: 'SocialMessaging', action: 'PutWhatsAppBusinessAccountEventDestinations', parameters: { id: waba, eventDestinations: events }, physicalResourceId: cr.PhysicalResourceId.of(waba) });
  new cr.AwsCustomResource(stack, 'WhatsAppEvents', {
    onUpdate: destination([{ eventDestinationArn: topic.topicArn, roleArn: publisher.roleArn }]), onDelete: destination([]),
    policy: cr.AwsCustomResourcePolicy.fromStatements([
      new iam.PolicyStatement({ actions: ['social-messaging:PutWhatsAppBusinessAccountEventDestinations'], resources: [wabaArn] }),
      new iam.PolicyStatement({ actions: ['iam:PassRole'], resources: [publisher.roleArn] }),
    ]),
    installLatestAwsSdk: false, logGroup: new LogGroup(stack, 'WhatsAppEventsLogs', { retention: RetentionDays.TWO_WEEKS, removalPolicy: DESTROY }),
  });

  helpline.addEnvironment('HELPLINE_WHATSAPP_PHONE', phone);
  helpline.addEnvironment('HELPLINE_WHATSAPP_NUMBER', number);
  can(helpline, ['social-messaging:SendWhatsAppMessage'], phoneArn);
  stack.alarm('WhatsAppDeadAlarm', dead.metricApproximateNumberOfMessagesVisible({ period: Duration.minutes(1), statistic: 'max' }), 'A WhatsApp question failed every retry and got no reply. Check the helpline logs.');
  return { topic, dead };
}
