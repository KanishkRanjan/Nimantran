import { describe, test, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup, act, within } from '@testing-library/react';
import { ControlRoom } from '../src/ControlRoom.jsx';

afterEach(() => { cleanup(); vi.useRealTimers(); });

const ID = 'abcdefghjkmn', KEY = 'k'.repeat(32);
const view = (more = {}) => ({
  wedding: { one: 'Meera', two: 'Aarav', venue: 'Lake Garden' },
  guests: [
    { id: 'g1', name: 'Nani ji', size: 2, rsvp: 'yes', trip: {}, arrived: true },
    { id: 'g2', name: 'Gupta family', size: 4, rsvp: 'yes', trip: {}, plan: { state: 'help' }, phone: '9800000000' },
  ],
  ...more,
});

function fakeApi({ health = { aws: true, live: true }, places, book = view(), fail } = {}) {
  const asked = [];
  return {
    asked,
    get: async (path, token) => {
      asked.push([path, token]);
      if (path === '/api/health') return health;
      if (path.endsWith('/places')) { if (!places) throw new Error('Not found.'); return { places }; }
      if (fail) throw new Error(fail);
      return typeof book === 'function' ? book() : book;
    },
  };
}
function fakeLive() {
  const live = { opened: [], stopped: 0 };
  live.follow = options => { live.opened.push(options); return () => { live.stopped++; }; };
  live.say = message => act(() => live.opened.at(-1).on(message));
  return live;
}
const MapStub = props => <div data-testid="map" data-style={props.style ?? ''} data-pins={Object.keys(props.positions).join(',')} data-places={props.places.length} />;

describe('control room', () => {
  test('shows the headcount, who needs a call, and opens one live connection as host', async () => {
    const api = fakeApi(), live = fakeLive();
    render(<ControlRoom eventId={ID} hostKey={KEY} api={api} follow={live.follow} Map={MapStub} />);
    expect(await screen.findByText('Control room')).toBeTruthy();
    const tile = name => screen.getByText(name).closest('.tile').querySelector('b').textContent;
    expect([tile('coming'), tile('reached'), tile('on the way'), tile('need help')]).toEqual(['6', '2', '4', '4']);
    expect(screen.getByText('Gupta family').closest('li').textContent).toContain('9800000000');
    expect(screen.getByText('Live')).toBeTruthy();
    expect(live.opened).toHaveLength(1);
    expect(live.opened[0]).toMatchObject({ role: 'host', eventId: ID, token: KEY });
    expect(api.asked).toContainEqual([`/api/w/${ID}`, KEY]);
  });

  test('news, alerts and positions arrive live, with labels', async () => {
    const live = fakeLive();
    render(<ControlRoom eventId={ID} hostKey={KEY} api={fakeApi()} follow={live.follow} Map={MapStub} />);
    await screen.findByText('Control room');
    await live.say({ type: 'event', kind: 'news.match', at: 't1', detail: { story: { headline: 'Fog delays trains', url: 'https://a.test/1', outlet: 'Example News', status: 'reported' } } });
    await live.say({ type: 'event', kind: 'radar.planb', at: 't2', detail: { guestIds: ['g2'], simulated: true } });
    await live.say({ type: 'event', kind: 'driver.location', at: 't3', detail: { driverId: '3', lat: 24.5, lng: 73.6 } });
    const news = screen.getByRole('region', { name: 'News on their routes' });
    expect(within(news).getByText('Reported')).toBeTruthy();
    expect(within(news).getByRole('link', { name: 'Fog delays trains' }).getAttribute('href')).toBe('https://a.test/1');
    const alerts = screen.getByRole('region', { name: 'Alerts' });
    expect(within(alerts).getByText(/Plan B ready for 1 household/)).toBeTruthy();
    expect(within(alerts).getByText('Simulated feed')).toBeTruthy();
    expect(screen.getByTestId('map').dataset.pins).toBe('driver:3');
    expect(live.opened).toHaveLength(1);
  });

  test('a nudge reloads the book once, without reopening the connection', async () => {
    let n = 0;
    const api = fakeApi({ book: () => view({ guests: [{ id: 'g1', name: 'Nani ji', size: 2, rsvp: 'yes', arrived: n++ > 0 }] }) }), live = fakeLive();
    render(<ControlRoom eventId={ID} hostKey={KEY} api={api} follow={live.follow} Map={MapStub} />);
    await screen.findByText('Control room');
    vi.useFakeTimers();
    await live.say({ type: 'book' }); await live.say({ type: 'book' }); await live.say({ type: 'open' });
    await act(async () => { await vi.advanceTimersByTimeAsync(300); });
    vi.useRealTimers();
    expect(api.asked.filter(([p]) => p === `/api/w/${ID}`)).toHaveLength(2);
    expect(await screen.findByText('2', { selector: '.reached b' })).toBeTruthy();
    expect(live.opened).toHaveLength(1);
  });

  test('without the live channel it polls, and says so', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const api = fakeApi({ health: { aws: true } }), live = fakeLive();
    render(<ControlRoom eventId={ID} hostKey={KEY} api={api} follow={live.follow} Map={MapStub} />);
    expect(await screen.findByText('Updates every 15 seconds')).toBeTruthy();
    await act(async () => { vi.advanceTimersByTime(15000); });
    expect(api.asked.filter(([p]) => p === `/api/w/${ID}`).length).toBeGreaterThanOrEqual(2);
    expect(live.opened).toHaveLength(0);
  });

  test('marked places and the map style from health reach the map', async () => {
    const places = [{ id: 'gate-1', kind: 'gate', name: { en: 'Gate 1' }, lat: 24.6, lng: 73.7 }];
    render(<ControlRoom eventId={ID} hostKey={KEY} api={fakeApi({ places, health: { aws: true, live: true, map: 'https://maps.example/style' } })} follow={fakeLive().follow} Map={MapStub} />);
    await screen.findByText('Control room');
    const map = await screen.findByTestId('map');
    await vi.waitFor(() => expect(map.dataset.places).toBe('1'));
    expect(map.dataset.style).toBe('https://maps.example/style');
  });

  test('wording comes from the event’s template when it has some', async () => {
    render(<ControlRoom eventId={ID} hostKey={KEY} api={fakeApi({ book: view({ template: { words: { room: 'Event desk', coming: 'attending' } } }) })} follow={fakeLive().follow} Map={MapStub} />);
    expect(await screen.findByText('Event desk')).toBeTruthy();
    expect(screen.getByText('attending')).toBeTruthy();
  });

  test('a book that will not open says why', async () => {
    render(<ControlRoom eventId={ID} hostKey={KEY} api={fakeApi({ fail: 'This book doesn’t open with that link.' })} follow={fakeLive().follow} Map={MapStub} />);
    expect(await screen.findByText('This control room won’t open.')).toBeTruthy();
    expect(screen.getByText('This book doesn’t open with that link.')).toBeTruthy();
  });
});
