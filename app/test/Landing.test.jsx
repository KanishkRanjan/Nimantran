import { test, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import { Landing } from '../src/landing/Landing.jsx';
import { STEPS, AWS, AUDIENCES, FAQ, CREDITS } from '../src/landing/copy.js';
import { HOOK } from '../src/landing/Screens.jsx';
import { WORDS } from '../src/words.js';
import { REDUCE } from '../src/landing/motion.js';

afterEach(cleanup);

const media = reduce => q => ({ matches: q === REDUCE ? reduce : false, addEventListener() {}, removeEventListener() {} });
const noDemo = () => Promise.resolve();
const fakeScene = () => {
  const calls = { updates: [], disposed: false };
  const load = vi.fn(async () => ({ STOPS: [0, 0.33, 0.66, 1], arrivedAt: p => Math.round(p * 400), startJourney: () => ({ update: u => calls.updates.push(u), pointer() {}, pause() {}, dispose() { calls.disposed = true; } }) }));
  return { calls, load };
};

test('the page says what Nimantran does, how it works, who it is for, and which AWS services do the work', () => {
  render(<Landing media={media(true)} webgl={() => true} loadDemo={noDemo} />);
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Every wedding guest, to the right gate.');
  for (const s of STEPS) expect(screen.getByRole('heading', { name: s.title })).toBeTruthy();
  for (const a of AUDIENCES) expect(screen.getByRole('heading', { name: a.title })).toBeTruthy();
  const aws = document.getElementById('aws');
  for (const [service] of AWS) expect(aws.textContent).toContain(service);
  for (const [q] of FAQ) expect(screen.getByText(q)).toBeTruthy();
});

test('the safety promises are on the page', () => {
  render(<Landing media={media(true)} webgl={() => true} loadDemo={noDemo} />);
  expect(screen.getByRole('heading', { name: 'It never books or pays' })).toBeTruthy();
  expect(screen.getByRole('heading', { name: 'It says it is an AI' })).toBeTruthy();
  expect(document.getElementById('helpline').textContent).toContain('112');
});

test('the calls to action lead to a new guest book and to the example', () => {
  render(<Landing media={media(true)} webgl={() => true} loadDemo={noDemo} />);
  const starts = screen.getAllByRole('link', { name: 'Start your guest book' });
  expect(starts.length).toBeGreaterThanOrEqual(3);
  for (const a of starts) expect(a.getAttribute('href')).toBe('/new');
  for (const a of screen.getAllByRole('link', { name: 'Try the example' })) expect(a.getAttribute('href')).toBe('#room');
  expect(document.getElementById('room').querySelector('#panel')).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Privacy' }).getAttribute('href')).toBe('/privacy');
});

test('the cited fog figures keep their sources', () => {
  render(<Landing media={media(true)} webgl={() => true} loadDemo={noDemo} />);
  expect(screen.getByText('33 flights cancelled, 103 delayed')).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Business Today, 17 December' }).getAttribute('href')).toMatch(/^https:\/\/www\.businesstoday\.in\//);
});

test('with reduced motion the 3D scene is never loaded and the page stays still', () => {
  const { load } = fakeScene();
  const { container } = render(<Landing media={media(true)} webgl={() => true} loadScene={load} loadDemo={noDemo} />);
  expect(load).not.toHaveBeenCalled();
  expect(container.querySelector('canvas.lp-canvas')).toBeNull();
  expect(container.querySelector('.lp').dataset.motion).toBe('still');
});

test('without WebGL the page stays still', () => {
  const { load } = fakeScene();
  const { container } = render(<Landing media={media(false)} webgl={() => false} loadScene={load} loadDemo={noDemo} />);
  expect(load).not.toHaveBeenCalled();
  expect(container.querySelector('.lp').dataset.motion).toBe('still');
});

test('with motion the scene loads, follows the scroll, and is released when the page goes', async () => {
  const { calls, load } = fakeScene();
  const { container, unmount } = render(<Landing media={media(false)} webgl={() => true} loadScene={load} loadDemo={noDemo} />);
  await waitFor(() => expect(container.querySelector('.lp').dataset.ready).toBe('yes'));
  expect(load).toHaveBeenCalledOnce();
  expect(calls.updates.at(-1).progress).toBeGreaterThanOrEqual(0);
  expect(container.querySelector('.lp-map-count').textContent).toMatch(/of 400 example guests have arrived/);
  unmount();
  expect(calls.disposed).toBe(true);
});

test('if the scene fails to load the page falls back to still', async () => {
  const { container } = render(<Landing media={media(false)} webgl={() => true} loadScene={() => Promise.reject(new Error('offline'))} loadDemo={noDemo} />);
  await waitFor(() => expect(container.querySelector('.lp').dataset.motion).toBe('still'));
});

test('switching the template changes the guest link wording, from the real templates', () => {
  render(<Landing media={media(true)} webgl={() => true} loadDemo={noDemo} />);
  const blessing = screen.getByTestId('template-blessing');
  const before = blessing.textContent;
  fireEvent.click(screen.getByRole('button', { name: 'College fest' }));
  expect(screen.getByRole('button', { name: 'College fest' }).getAttribute('aria-pressed')).toBe('true');
  expect(blessing.textContent).not.toBe(before);
  expect(blessing.textContent).toBe('You’re invited');
});

test('the interactive example is loaded once the page is on screen', () => {
  const demo = vi.fn(() => Promise.resolve());
  render(<Landing media={media(true)} webgl={() => true} loadDemo={demo} />);
  expect(demo).toHaveBeenCalledOnce();
});

const hero = container => container.querySelector('.lp-hero-art');
const hookStatus = container => hero(container).querySelector('[data-testid="hook-row"]').textContent;
const needHelp = container => [...hero(container).querySelectorAll('.ui-tile')].find(t => t.querySelector('dt').textContent === WORDS.needHelp).querySelector('dd').textContent;

test('with reduced motion the hero shows the train already sorted out', () => {
  const { container } = render(<Landing media={media(true)} webgl={() => true} loadDemo={noDemo} />);
  expect(hero(container).dataset.phase).toBe('after');
  expect(hookStatus(container)).toContain('New plan confirmed');
  expect(hookStatus(container)).not.toContain('Cancelled');
  expect(needHelp(container)).toBe('15');
});

test('with motion the hero starts on the cancelled train and then shows the new plan', async () => {
  const { load } = fakeScene();
  const { container, unmount } = render(<Landing media={media(false)} webgl={() => true} loadScene={load} loadDemo={noDemo} hookAt={30} />);
  expect(hero(container).dataset.phase).toBe('before');
  expect(hookStatus(container)).toContain('Cancelled');
  expect(needHelp(container)).toBe('17');
  await waitFor(() => expect(hero(container).dataset.phase).toBe('after'));
  expect(hookStatus(container)).toContain('New plan confirmed');
  expect(needHelp(container)).toBe('15');
  unmount();
});

test('the hero headcounts add up before and after the new plan', () => {
  for (const phase of ['before', 'after']) {
    const [coming, reached, onTheWay, help] = HOOK[phase].tiles;
    expect(coming).toBe(reached + onTheWay + help);
  }
});

test('the footer credits three.js', () => {
  const { container } = render(<Landing media={media(true)} webgl={() => true} loadDemo={noDemo} />);
  const foot = container.querySelector('footer');
  expect(CREDITS).toMatch(/three\.js/);
  expect(foot.textContent).toContain(CREDITS);
});
