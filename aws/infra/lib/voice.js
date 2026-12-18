import { Duration, RemovalPolicy } from 'aws-cdk-lib';
import * as ec2 from 'aws-cdk-lib/aws-ec2';
import * as ecs from 'aws-cdk-lib/aws-ecs';
import * as elb from 'aws-cdk-lib/aws-elasticloadbalancingv2';
import * as cf from 'aws-cdk-lib/aws-cloudfront';
import * as origins from 'aws-cdk-lib/aws-cloudfront-origins';
import { Platform } from 'aws-cdk-lib/aws-ecr-assets';
import { LogGroup, RetentionDays } from 'aws-cdk-lib/aws-logs';
import { Secret } from 'aws-cdk-lib/aws-secretsmanager';
import { READ } from './stack.js';
import { ROOT } from './pages.js';

export const MODEL = 'amazon.nova-2-5-sonic', PORT = 8080;
// AWS's own list of the addresses CloudFront calls origins from, in us-east-1. Check it with:
// aws ec2 describe-managed-prefix-lists --filters Name=prefix-list-name,Values=com.amazonaws.global.cloudfront.origin-facing
const CLOUDFRONT = 'pl-3b927c52';

// Live voice calls: CloudFront -> private load balancer -> one small Fargate task -> Bedrock.
export function addVoice(stack, { live, can }) {
  const { table, api, cdn } = stack;
  const secret = new Secret(stack, 'VoiceSecret', { description: 'Signs one-minute voice tickets', generateSecretString: { passwordLength: 48, excludePunctuation: true }, removalPolicy: RemovalPolicy.DESTROY });
  api.addEnvironment('VOICE_SECRET_ARN', secret.secretArn);
  can(api, ['secretsmanager:GetSecretValue'], secret.secretArn);

  // No NAT gateway: the task sits in a public subnet so it can reach AWS, but only the load balancer can reach it.
  const vpc = new ec2.Vpc(stack, 'Vpc', { maxAzs: 2, natGateways: 0, restrictDefaultSecurityGroup: false, subnetConfiguration: [{ name: 'task', subnetType: ec2.SubnetType.PUBLIC, cidrMask: 24 }, { name: 'alb', subnetType: ec2.SubnetType.PRIVATE_ISOLATED, cidrMask: 24 }] });
  // CloudFront can't reach zone use1-az3, and letters like "us-east-1a" mean different zones in each account, so name the zones by id.
  for (const subnets of [vpc.publicSubnets, vpc.isolatedSubnets]) subnets.forEach((s, i) => { s.node.defaultChild.availabilityZone = undefined; s.node.defaultChild.availabilityZoneId = ['use1-az1', 'use1-az2'][i]; });
  vpc.addGatewayEndpoint('DynamoDb', { service: ec2.GatewayVpcEndpointAwsService.DYNAMODB });
  const albGroup = new ec2.SecurityGroup(stack, 'VoiceAlbGroup', { vpc, allowAllOutbound: false, description: 'CloudFront to voice load balancer' });
  const taskGroup = new ec2.SecurityGroup(stack, 'VoiceTaskGroup', { vpc, allowAllOutbound: false, description: 'Voice load balancer to voice task' });
  albGroup.addIngressRule(ec2.Peer.prefixList(CLOUDFRONT), ec2.Port.tcp(80), 'CloudFront only');
  albGroup.addEgressRule(taskGroup, ec2.Port.tcp(PORT), 'Voice task');
  taskGroup.addIngressRule(albGroup, ec2.Port.tcp(PORT), 'Load balancer only');
  taskGroup.addEgressRule(ec2.Peer.anyIpv4(), ec2.Port.tcp(443), 'AWS services');

  const task = new ecs.FargateTaskDefinition(stack, 'VoiceTask', { cpu: 256, memoryLimitMiB: 512, runtimePlatform: { cpuArchitecture: ecs.CpuArchitecture.ARM64, operatingSystemFamily: ecs.OperatingSystemFamily.LINUX } });
  task.addContainer('voice', {
    image: ecs.ContainerImage.fromAsset(ROOT, { file: 'aws/voice/Dockerfile', platform: Platform.LINUX_ARM64, exclude: ['*', ...['package.json', 'src/event.js', 'web/plan.js', 'aws/src/store.js', 'aws/src/templates/*.js', 'aws/voice/*.js', 'aws/voice/package.json', 'aws/voice/package-lock.json', 'aws/voice/Dockerfile*'].map(f => '!' + f)] }),
    portMappings: [{ containerPort: PORT }], stopTimeout: Duration.seconds(30), readonlyRootFilesystem: true, // the server gives live calls 20 seconds to finish
    environment: { TABLE: table.tableName, VOICE_SECRET_ARN: secret.secretArn, VOICE_MODEL_ID: MODEL, ORIGINS: 'https://' + cdn.distributionDomainName, AWS_REGION: stack.region, PORT: String(PORT) },
    logging: ecs.LogDrivers.awsLogs({ streamPrefix: 'voice', logGroup: new LogGroup(stack, 'VoiceLogs', { retention: RetentionDays.TWO_WEEKS, removalPolicy: RemovalPolicy.DESTROY }) })
  });
  const role = { addToRolePolicy: p => task.addToTaskRolePolicy(p) };
  can(role, [...READ, 'dynamodb:PutItem'], table.tableArn);
  can(role, ['secretsmanager:GetSecretValue'], secret.secretArn);
  can(role, ['bedrock:InvokeModel'] /* AWS checks this one for live streams too */, `arn:aws:bedrock:${stack.region}::foundation-model/${MODEL}`);

  const service = new ecs.FargateService(stack, 'VoiceService', { cluster: new ecs.Cluster(stack, 'VoiceCluster', { vpc }), taskDefinition: task, desiredCount: 1, assignPublicIp: true, vpcSubnets: { subnetType: ec2.SubnetType.PUBLIC }, securityGroups: [taskGroup], minHealthyPercent: 100, maxHealthyPercent: 200, circuitBreaker: { rollback: true }, healthCheckGracePeriod: Duration.seconds(30) });
  // Or the first task starts before it can fetch its image, and removing the stack pulls the internet away from a running task.
  service.node.addDependency(vpc.internetConnectivityEstablished); for (const s of vpc.publicSubnets) service.node.addDependency(s.internetConnectivityEstablished);
  const alb = new elb.ApplicationLoadBalancer(stack, 'VoiceAlb', { vpc, internetFacing: false, vpcSubnets: { subnetType: ec2.SubnetType.PRIVATE_ISOLATED }, securityGroup: albGroup, idleTimeout: Duration.minutes(5), dropInvalidHeaderFields: true });
  const targets = alb.addListener('Http', { port: 80, open: false }).addTargets('Voice', { port: PORT, protocol: elb.ApplicationProtocol.HTTP, targets: [service], deregistrationDelay: Duration.seconds(30), healthCheck: { path: '/voice/health', interval: Duration.seconds(15), healthyThresholdCount: 2 } });

  const origin = origins.VpcOrigin.withApplicationLoadBalancer(alb, { protocolPolicy: cf.OriginProtocolPolicy.HTTP_ONLY, httpPort: 80 });
  for (const path of ['/voice', '/voice/*']) cdn.addBehavior(path, origin, { ...live, originRequestPolicy: cf.OriginRequestPolicy.ALL_VIEWER });
  stack.alarm('VoiceDownAlarm', targets.metrics.unhealthyHostCount({ period: Duration.minutes(1) }), 'The voice server is failing its health check.', 1, 3);
}
