export const SEND_EVERY_MS = 20000, BUZZ = [200, 100, 200];
const DENIED = 1;

export const urgent = message => message?.type === 'event' && ((message.kind === 'guest.arrived' && !!message.detail?.alert) || message.kind === 'helpline.emergency' || (message.kind === 'host.alert' && message.detail?.kind === 'late.arrival'));

export function sharer({ post, geo = globalThis.navigator?.geolocation, now = () => Date.now(), every = SEND_EVERY_MS, onStop = () => {}, onError = () => {} }) {
  let watch = null, last = -Infinity, consent = false;
  function stop(why) { if (watch === null) return; geo.clearWatch(watch); watch = null; onStop(why); }
  async function send(p) {
    if (watch === null || now() - last < every) return; last = now();
    const agreed = consent; consent = false;
    try { const r = await post({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy, ...(agreed && { consent: true }) }); if (r?.sharing === false) stop('server'); }
    catch (e) { consent ||= agreed; onError(e); if (e.status === 409 || e.status === 404) stop('refused'); }
  }
  function start(agreed = false) {
    if (watch !== null) return true; if (!geo) return false;
    consent = agreed; last = -Infinity;
    watch = geo.watchPosition(send, e => { onError(e); if (e.code === DENIED) stop('denied'); }, { enableHighAccuracy: true, maximumAge: 10000, timeout: 30000 });
    return true;
  }
  return { start, stop, get on() { return watch !== null; } };
}

export function notify(text, { N = globalThis.Notification, vibrate = globalThis.navigator?.vibrate?.bind(globalThis.navigator) } = {}) {
  vibrate?.(BUZZ);
  if (N?.permission === 'granted') { new N(text); return true; }
  return false;
}

export const canBuzz = (N = globalThis.Notification) => !!N && N.permission === 'default';
