import { test, expect } from 'vitest';
import { STOPS, arrivedAt } from '../src/landing/journey.js';
import * as N from '../../web/engine.js';

const guests = N.makeEvent().reduce((n, h) => n + h.size, 0);

test('the scene has one stop per step of how it works, from the top to the end', () => {
  expect(STOPS).toEqual([0, 0.33, 0.66, 1]);
});

test('the arrival count comes from the example event and only grows as you scroll', () => {
  expect(arrivedAt(0)).toBe(0);
  expect(arrivedAt(1)).toBe(guests);
  let last = 0;
  for (let p = 0; p <= 1; p += 0.01) { const n = arrivedAt(p); expect(n).toBeGreaterThanOrEqual(last); last = n; }
});
