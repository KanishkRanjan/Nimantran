import { useEffect, useRef } from 'react';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import 'maplibre-gl/dist/maplibre-gl.css';
import { pins, centre } from './room.js';

export const sendOrigin = url => ({ url, referrerPolicy: 'origin' });

export function PinList({ list, words }) {
  if (!list.length) return <p className="quiet">{words.noPlaces}</p>;
  return (
    <ul className="pins">
      {list.map(p => (
        <li key={p.key}>
          <b>{p.label}</b> <small>{words[p.kind] ?? p.kind}{p.simulated ? ` · ${words.simulated}` : ''}</small>
        </li>
      ))}
    </ul>
  );
}

export function RoomMap({ style, places, positions, guests, words, load = () => import('maplibre-gl') }) {
  const box = useRef(null), map = useRef(null), markers = useRef([]), lib = useRef(null);
  const list = pins(places, positions, guests);

  useEffect(() => {
    if (!style) return undefined;
    let gone = false;
    load().then(maplibre => {
      if (gone) return;
      maplibre.setWorkerUrl(workerUrl);
      lib.current = maplibre;
      const { lng, lat, zoom } = centre(places);
      map.current = new maplibre.Map({ container: box.current, style, center: [lng, lat], zoom, attributionControl: { compact: true }, transformRequest: sendOrigin });
    });
    return () => { gone = true; map.current?.remove(); map.current = null; };
  }, [style]);

  useEffect(() => {
    if (!map.current || !lib.current) return;
    for (const m of markers.current) m.remove();
    markers.current = list.map(p => {
      const el = document.createElement('span');
      el.className = `pin ${p.kind}${p.simulated ? ' simulated' : ''}`;
      el.title = p.label;
      return new lib.current.Marker({ element: el }).setLngLat([p.lng, p.lat]).addTo(map.current);
    });
  });

  if (!style) return <><p className="quiet">{words.mapOff}</p><PinList list={list} words={words} /></>;
  return <><div className="map" ref={box} role="region" aria-label={words.map} /><PinList list={list} words={words} /></>;
}
