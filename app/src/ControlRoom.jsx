import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { follow as liveFollow, batched } from '../../web/live.js';
import { call } from '../../web/common.js';
import { headcount, needsCall, emptyFeed, feed, eventOf } from './room.js';
import { words as wordsFor } from './words.js';
import { RoomMap } from './RoomMap.jsx';

const POLL_MS = 15000;
export const defaultApi = { get: (path, token) => call(path, token) };

function Tiles({ count, words }) {
  const tiles = [['coming', count.coming], ['reached', count.reached], ['onTheWay', count.onTheWay], ['needHelp', count.needHelp]];
  return <div className="tiles">{tiles.map(([k, n]) => <div key={k} className={`tile ${k}`}><b>{n}</b><small>{words[k]}</small></div>)}</div>;
}

function News({ news, words }) {
  return (
    <section className="panel news" aria-label={words.news}>
      <h2>{words.news}</h2>
      {news.length ? <ul>{news.map(n => (
        <li key={n.url}><span className={`st ${n.status === 'confirmed' ? 'bad' : 'calm'}`}>{words[n.status]}</span> <a href={n.url} target="_blank" rel="noopener noreferrer">{n.headline}</a>{n.outlet ? <small> {n.outlet}</small> : null}</li>
      ))}</ul> : <p className="quiet">{words.noNews}</p>}
    </section>
  );
}

function Alerts({ alerts, stuck, words }) {
  return (
    <section className="panel alerts" aria-label={words.alerts}>
      <h2>{words.alerts}</h2>
      {alerts.length ? <ul>{alerts.map(a => <li key={a.id}>{a.text}{a.simulated ? <small className="sim"> {words.simulated}</small> : null}</li>)}</ul> : <p className="quiet">{words.noAlerts}</p>}
      <h3>{words.attention}</h3>
      {stuck.length ? <ul>{stuck.map(g => <li key={g.id}><b>{g.name}</b>{g.phone ? <> · <a href={`tel:${g.phone}`}>{g.phone}</a></> : null}</li>)}</ul> : <p className="quiet">{words.nobody}</p>}
    </section>
  );
}

export function ControlRoom({ eventId, hostKey, api = defaultApi, follow = liveFollow, Map = RoomMap }) {
  const [view, setView] = useState(null), [error, setError] = useState(''), [health, setHealth] = useState({}), [places, setPlaces] = useState([]);
  const [state, dispatch] = useReducer((s, { message, guests }) => feed(s, message, guests), emptyFeed), guests = useRef([]);
  guests.current = view?.guests ?? [];

  const reload = useCallback(() => api.get(`/api/e/${eventId}`, hostKey).then(v => { setView(v); setError(''); }, e => setError(e.message)), [api, eventId, hostKey]);

  useEffect(() => {
    reload();
    api.get('/api/health').then(setHealth, () => setHealth({}));
    api.get(`/api/e/${eventId}/places`, hostKey).then(r => setPlaces(r.places ?? []), () => setPlaces([]));
  }, [reload]);

  useEffect(() => {
    if (!health.live) { const t = setInterval(reload, POLL_MS); return () => clearInterval(t); }
    const nudge = batched(reload);
    return follow({ role: 'host', eventId, token: hostKey, on: message => { if (message.type === 'event') dispatch({ message, guests: guests.current }); else nudge(); } });
  }, [health.live, reload]);

  const words = wordsFor(view?.template);
  if (!view) return error ? <div className="empty"><h3>{words.lost}</h3><p>{error}</p></div> : <p className="loading">…</p>;
  const ev = eventOf(view);
  return (
    <main className="room wrap">
      <header className="who">
        <div><h1>{words.room}</h1><p>{[ev.one, ev.two].filter(Boolean).join(' and ')}{ev.venue ? `, ${ev.venue}` : ''}</p></div>
        <div className="when"><span className={`st ${health.live ? 'good' : 'calm'}`}>{health.live ? words.live : words.polling}</span><a className="btn small edge" href={`/e/${eventId}`}>{words.back}</a></div>
      </header>
      <Tiles count={headcount(view.guests)} words={words} />
      <div className="grid">
        <section className="panel mapbox" aria-label={words.map}><h2>{words.map}</h2><Map style={health.map} places={places} positions={state.positions} guests={view.guests} words={words} /></section>
        <News news={state.news} words={words} />
        <Alerts alerts={state.alerts} stuck={needsCall(view.guests)} words={words} />
      </div>
    </main>
  );
}
