import * as connect from 'aws-cdk-lib/aws-connect';
import * as iam from 'aws-cdk-lib/aws-iam';
import { Aws, Fn } from 'aws-cdk-lib';

export const COUNTRIES = ['US', 'GB', 'CA', 'AU', 'SG'];
export const DEFAULT_COUNTRY = 'US';

export const flowContent = (functionArn, eventId) => JSON.stringify({
  Version: '2019-10-30', StartAction: 'greet',
  Actions: [
    { Identifier: 'greet', Type: 'MessageParticipant', Parameters: { Text: 'This is an AI helpline answering for the hosts.' }, Transitions: { NextAction: 'ask', Errors: [], Conditions: [] } },
    { Identifier: 'ask', Type: 'InvokeLambdaFunction', Parameters: { LambdaFunctionARN: functionArn, InvocationTimeLimitSeconds: '8', LambdaInvocationAttributes: { eventId, question: '$.Attributes.question', guestId: '$.Attributes.guestId' } }, Transitions: { NextAction: 'say', Errors: [{ NextAction: 'fail', ErrorType: 'NoMatchingError' }], Conditions: [] } },
    { Identifier: 'say', Type: 'MessageParticipant', Parameters: { Text: '$.External.text' }, Transitions: { NextAction: 'end', Errors: [], Conditions: [] } },
    { Identifier: 'fail', Type: 'MessageParticipant', Parameters: { Text: 'Sorry, the helpline can’t answer just now. Please ring the family.' }, Transitions: { NextAction: 'end', Errors: [], Conditions: [] } },
    { Identifier: 'end', Type: 'DisconnectParticipant', Parameters: {}, Transitions: {} },
  ],
});

export function addConnect(stack, { can, helpline: { helpline }, country = DEFAULT_COUNTRY, eventId = 'set-me' }) {
  if (!COUNTRIES.includes(country)) throw new Error(`Connect phone numbers here are for ${COUNTRIES.join(', ')}. India needs a separate request to AWS Support: ask the team which country’s number to use.`);
  const instance = new connect.CfnInstance(stack, 'ConnectInstance', {
    identityManagementType: 'CONNECT_MANAGED', instanceAlias: Fn.join('-', [stack.stackName.toLowerCase(), 'helpline', Aws.ACCOUNT_ID]), attributes: { inboundCalls: true, outboundCalls: false },
  });
  new connect.CfnIntegrationAssociation(stack, 'ConnectHelplineLambda', { instanceId: instance.attrArn, integrationType: 'LAMBDA_FUNCTION', integrationArn: helpline.functionArn });
  helpline.addPermission('ConnectInvoke', { principal: new iam.ServicePrincipal('connect.amazonaws.com'), sourceArn: instance.attrArn, sourceAccount: stack.account });
  const flow = new connect.CfnContactFlow(stack, 'ConnectHelplineFlow', { instanceArn: instance.attrArn, name: 'Nimantran helpline', type: 'CONTACT_FLOW', content: flowContent(helpline.functionArn, eventId) });
  const number = new connect.CfnPhoneNumber(stack, 'ConnectNumber', { targetArn: instance.attrArn, countryCode: country, type: 'DID', description: 'Nimantran guest helpline' });
  stack.connectFlow = flow;
  return { instance, flow, number };
}
