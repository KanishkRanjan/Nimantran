// The only file that talks to Bedrock. openStream(input, signal) resolves once the stream is open and gives the model's events.
import { BedrockRuntimeClient, InvokeModelWithBidirectionalStreamCommand } from '@aws-sdk/client-bedrock-runtime';
import { NodeHttp2Handler } from '@smithy/node-http-handler';

export function bedrock({ region = 'ap-northeast-1', model = 'amazon.nova-2-5-sonic', client } = {}) {
  client ||= new BedrockRuntimeClient({ region, requestHandler: new NodeHttp2Handler({ requestTimeout: 300000, sessionTimeout: 300000, disableConcurrentStreams: false, maxConcurrentStreams: 20 }) });
  return async (input, abortSignal) => {
    const body = (async function* () { for await (const event of input) yield { chunk: { bytes: Buffer.from(JSON.stringify({ event })) } }; })();
    const answer = await client.send(new InvokeModelWithBidirectionalStreamCommand({ modelId: model, body }), { abortSignal });
    return (async function* () {
      for await (const part of answer.body) {
        if (part.chunk?.bytes) { const { event } = JSON.parse(Buffer.from(part.chunk.bytes).toString()); if (event) yield event; }
        else { const name = Object.keys(part)[0]; if (name) throw Object.assign(new Error('The model stream failed.'), { name }); }
      }
    })();
  };
}
