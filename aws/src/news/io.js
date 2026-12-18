import { BedrockRuntimeClient } from '@aws-sdk/client-bedrock-runtime';
import { EventBridgeClient } from '@aws-sdk/client-eventbridge';
import { ddb } from '../store.js';

let bedrock, events;
export const io = {
  ddb, fetch: (...a) => globalThis.fetch(...a), now: () => Date.now(),
  get bedrock() { return bedrock ||= new BedrockRuntimeClient({}); }, set bedrock(v) { bedrock = v; },
  get events() { return events ||= new EventBridgeClient({}); }, set events(v) { events = v; }
};
