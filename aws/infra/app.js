import { App } from 'aws-cdk-lib';
import { REGION } from './lib/region.js';
import { Nimantran } from './lib/stack.js';

// The CDK command line fills CDK_DEFAULT_ACCOUNT from whichever profile is signed in.
const app = new App();
new Nimantran(app, 'Nimantran', {
  env: { account: process.env.CDK_DEFAULT_ACCOUNT, region: REGION },
  voice: String(app.node.tryGetContext('voice')) === 'true',
  cdn: String(app.node.tryGetContext('cdn')) !== 'false',
  connect: String(app.node.tryGetContext('connect')) === 'true' && { country: app.node.tryGetContext('connectCountry') ?? undefined, eventId: app.node.tryGetContext('connectEvent') ?? undefined },
  siteHost: app.node.tryGetContext('siteHost'),
  alarmEmail: app.node.tryGetContext('alarmEmail'),
  waitSeconds: app.node.tryGetContext('waitSeconds'),
  whatsapp: app.node.tryGetContext('whatsappPhone') && { phone: app.node.tryGetContext('whatsappPhone'), waba: app.node.tryGetContext('whatsappWaba'), number: String(app.node.tryGetContext('whatsappNumber') ?? '') }
});
