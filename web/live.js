export const PROTOCOL = 'nimantran-live';
const FIRST_WAIT = 1000, LONGEST_WAIT = 30000, SETTLE = 250;

export const liveUrl = (where, page = globalThis.document) => page?.querySelector?.('meta[name="nimantran-live"]')?.content || `${where.protocol === 'https:' ? 'wss' : 'ws'}://${where.host}/live`;

export function follow({ role, eventId, token, on, Socket = WebSocket, where = location, page = globalThis.document }) {
  let socket, wait = FIRST_WAIT, timer, stopped = false;
  const url = liveUrl(where, page);
  function open() {
    socket = new Socket(url, [PROTOCOL, `${role}.${eventId}.${token}`]);
    socket.onopen = () => { wait = FIRST_WAIT; on({ type: 'open' }); };
    socket.onmessage = e => on(JSON.parse(e.data));
    socket.onclose = () => { if (stopped) return; timer = setTimeout(open, wait); wait = Math.min(wait * 2, LONGEST_WAIT); };
  }
  open();
  return () => { stopped = true; clearTimeout(timer); socket.close(); };
}

export function batched(run, delay = SETTLE) {
  let timer = null;
  return () => { timer ??= setTimeout(() => { timer = null; run(); }, delay); };
}

export function headline(message, guests = []) {
  if (message.type !== 'event') return '';
  const d = message.detail ?? {}, name = id => guests.find(g => g.id === id)?.name ?? 'A guest';
  if (message.kind === 'news.match' && d.story) return `${d.story.status === 'confirmed' ? 'Confirmed' : 'Reported'}: ${d.story.headline}`;
  if (message.kind === 'guest.arrived') return `${name(d.guestId)} just reached ${d.gate ?? 'the venue'}${d.simulated ? ' (simulated walk)' : ''}`;
  if (message.kind === 'helpline.emergency') return `Emergency: ${name(d.guestId)} needs help now. They were told to ring 112. Ring them.`;
  if (message.kind === 'helpline.handover') return `${d.guestId ? name(d.guestId) : 'A guest'} asked the helpline something it couldn’t answer. Open Helpline to see it.`;
  if (message.kind === 'radar.planb') return `Plan B ready for ${d.guestIds?.length ?? 0} ${d.guestIds?.length === 1 ? 'household' : 'households'}${d.simulated ? ' (simulated feed)' : ''}`;
  if (message.kind === 'host.alert' && d.kind === 'replan.drafted') return `A new travel plan is drafted for ${d.guestIds?.length ?? 0} ${d.guestIds?.length === 1 ? 'household' : 'households'}${d.simulated ? ' (simulated)' : ''}. Open it to approve.`;
  if (message.kind === 'host.alert' && d.kind === 'late.arrival') return `${name(d.guestId)} will now arrive after the first session starts. Ring them.`;
  if (message.kind === 'radar.waitlist.stuck') return `A waitlisted ticket is still not confirmed${d.simulated ? ' (simulated feed)' : ''}`;
  return '';
}
