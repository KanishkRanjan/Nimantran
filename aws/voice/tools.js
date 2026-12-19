// What the model may do, for one household, in one call. The household comes from the ticket, never from the model.
import { introduced, readout, say } from './words.js';
const schema = (properties = {}) => ({ json: JSON.stringify({ type: 'object', properties, required: Object.keys(properties) }) });
export const specs = [
  { name: 'get_plan', description: 'Get this guest’s own travel plan and the words to read aloud.', inputSchema: schema() },
  { name: 'confirm_plan', description: 'Save that the guest agreed to the plan they just heard.', inputSchema: schema({ option_id: { type: 'string', description: 'The option_id from the latest plan.' } }) },
  { name: 'ask_for_help', description: 'Ask the family to get in touch, because the new plan doesn’t work for this guest.', inputSchema: schema() }
].map(toolSpec => ({ toolSpec }));
export const clean = (s, n = 80) => String(s ?? '').replace(/[\p{C}<>{}[\]`"\\]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, n);

// run() -> { result, read?, plan?, done? }. `answered` is false until this plan was heard in full and the guest spoke after it, then 'yes' or 'unclear'.
export function toolbox({ eventId, guestId, read, change }) {
  let seen = null, calls = 0;
  const no = next => ({ result: { saved: false, next } }), reread = 'Get the plan again and read it aloud.';
  // Confirming the same option id on a newer replan would be a different journey, so both have to match.
  const same = book => { const p = book.guest(guestId).plan; return !!p && !!seen && p.replan === seen.replan && p.option === seen.option; };
  const tools = {
    async get_plan() {
      const got = await read(eventId, book => { const g = book.guest(guestId), v = book.guestView(g.token); return { name: v.guest.name, host: v.event.hosts[0].name, plan: v.plan, replan: g.plan?.replan ?? null, words: { hi: v.template.hi.words, en: v.template.en.words } }; }), o = got.plan?.option, open = o && got.plan.state !== 'confirmed';
      seen = { replan: got.replan, option: o?.id ?? null, words: got.words };
      return { read: true, result: { guest_name: clean(got.name), ...(open && { option_id: o.id }), speak: introduced(clean(got.host, 60), readout(got.plan && { ...got.plan, option: o && { ...o, label: clean(o.label, 60) } }, got.words)), next: open ? 'Wait for the guest to answer.' : 'Ask if there is anything else about their journey.' } };
    },
    async confirm_plan({ option_id }, answered) {
      if (!seen?.option || option_id !== seen.option) return no(reread);
      if (!answered) return no('Read the plan aloud in full, ask if it works, and wait for the guest to answer.');
      if (answered !== 'yes') return no('The guest has not clearly said yes. If they said no, call ask_for_help. If not, ask again whether this plan works for them, and wait for a yes or a no.');
      const saved = await change(eventId, book => { if (!same(book)) return false; book.guestAct(book.guest(guestId).token, 'confirm', { option: option_id }); return true; });
      if (!saved) { seen = null; return no('Tell the guest that the plan has just changed. ' + reread); }
      return { done: true, plan: 'confirmed', result: { saved: true, speak: say('saved', seen.words), next: 'Say a short goodbye.' } };
    },
    async ask_for_help() {
      if (!seen) return no(reread);
      const asked = await change(eventId, book => { const g = book.guest(guestId); if (!g.plan) return false; book.guestAct(g.token, 'help', {}); return true; });
      if (!asked) return no('Tell the guest that they have no new plan to change, and that they can ring the family.');
      seen = { ...seen, option: null };
      return { done: true, plan: 'help', result: { saved: true, speak: say('help', seen.words), next: 'Say a short goodbye.' } };
    }
  };
  return async (name, content, answered) => {
    if (!Object.hasOwn(tools, name)) return no('Carry on with the travel plan.');
    if (++calls > 20) return no('Say goodbye, and ask the guest to use the buttons on the page.');
    let input; try { input = JSON.parse(content || '{}'); } catch { return no(reread); }
    try { return await tools[name](input && typeof input === 'object' ? input : {}, answered); }
    catch (e) { return no(e.status === 404 ? 'Say that this invitation is no longer in the guest book, and ask them to ring the family.' : e.status === 409 ? 'Tell the guest that the plan has changed. ' + reread : 'Say that it didn’t work and nothing was saved, and ask the guest to use the buttons on the page.'); }
  };
}
