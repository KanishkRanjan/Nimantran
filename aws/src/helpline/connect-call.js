import { Problem } from '../../../src/wedding.js';
import { answer } from './answer.js';

export const NO_ANSWER = 'Sorry, the helpline can’t answer just now. Please ring the family.';

export async function handler(event) {
  const parameters = event.Details?.Parameters ?? {}, { eventId, question, guestId, lang } = parameters;
  try {
    const r = await answer({ eventId, guestId: guestId || null, channel: 'call', question, lang });
    return { text: r.text, handover: String(r.handover), emergency: String(!!r.emergency) };
  } catch (e) {
    if (!(e instanceof Problem)) console.error(JSON.stringify({ error: e?.name, contact: event.Details?.ContactData?.ContactId }));
    return { text: e instanceof Problem ? e.message : NO_ANSWER, handover: 'true', emergency: 'false' };
  }
}
