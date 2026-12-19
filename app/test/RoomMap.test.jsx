import { test, expect, afterEach } from 'vitest';
import { render, screen, cleanup, waitFor } from '@testing-library/react';
import { RoomMap } from '../src/RoomMap.jsx';
import { WORDS } from '../src/words.js';

afterEach(cleanup);

const places = [{ id: 'gate-1', kind: 'gate', name: { en: 'Gate 1' }, lat: 24.6, lng: 73.7, main: true }];
const positions = { 'guest:g2': { kind: 'guest', id: 'g2', lat: 24.61, lng: 73.71, simulated: true } };
const guests = [{ id: 'g2', name: 'Gupta family' }];

function fakeMapLibre() {
  const made = { maps: [], markers: [], worker: null };
  class Map { constructor(o) { this.options = o; this.removed = false; made.maps.push(this); } remove() { this.removed = true; } }
  class Marker {
    constructor({ element }) { this.element = element; made.markers.push(this); }
    setLngLat(at) { this.at = at; return this; }
    addTo() { return this; }
    remove() { this.gone = true; }
  }
  return { made, load: async () => ({ Map, Marker, setWorkerUrl: url => { made.worker = url; } }) };
}

test('with no map on this site it says so and lists the places and positions', () => {
  render(<RoomMap style={undefined} places={places} positions={positions} guests={guests} words={WORDS} />);
  expect(screen.getByText(WORDS.mapOff)).toBeTruthy();
  expect(screen.getByText('Gate 1')).toBeTruthy();
  expect(screen.getByText('Gupta family').closest('li').textContent).toContain('Simulated feed');
});

test('with a map style it draws Amazon Location tiles, centred on the main gate, with a pin for each place and person', async () => {
  const lib = fakeMapLibre();
  const { rerender, unmount } = render(<RoomMap style="https://maps.example/style" places={places} positions={{}} guests={guests} words={WORDS} load={lib.load} />);
  await waitFor(() => expect(lib.made.maps).toHaveLength(1));
  const map = lib.made.maps[0];
  expect(map.options).toMatchObject({ style: 'https://maps.example/style', center: [73.7, 24.6], zoom: 15 });
  expect(lib.made.worker).toMatch(/maplibre-gl-worker/);
  expect(map.options.transformRequest('https://maps.geo.example/v2/tiles/1/2/3?key=k')).toEqual({ url: 'https://maps.geo.example/v2/tiles/1/2/3?key=k', referrerPolicy: 'origin' });
  rerender(<RoomMap style="https://maps.example/style" places={places} positions={positions} guests={guests} words={WORDS} load={lib.load} />);
  const live = lib.made.markers.filter(m => !m.gone);
  expect(live.map(m => [m.element.className, m.at])).toEqual([['pin gate', [73.7, 24.6]], ['pin guest simulated', [73.71, 24.61]]]);
  unmount();
  expect(map.removed).toBe(true);
});
