import { test, expect } from 'vitest';
import { pickMotion, progressAt, tiltFor, REDUCE } from '../src/landing/motion.js';

const media = reduce => q => ({ matches: q === REDUCE ? reduce : false });

test('motion is still when the visitor asks for reduced motion, even with WebGL', () => {
  expect(pickMotion({ media: media(true), webgl: () => true })).toBe('still');
});

test('motion is still without WebGL or without matchMedia', () => {
  expect(pickMotion({ media: media(false), webgl: () => false })).toBe('still');
  expect(pickMotion({ media: undefined, webgl: () => true })).toBe('still');
});

test('motion runs when WebGL works and motion is welcome', () => {
  expect(pickMotion({ media: media(false), webgl: () => true })).toBe('moving');
});

test('scroll progress passes each chapter stop exactly at its anchor and stays between 0 and 1', () => {
  const anchors = [0, 1000, 2000], stops = [0, 0.5, 1];
  expect(progressAt(-50, anchors, stops)).toBe(0);
  expect(progressAt(1000, anchors, stops)).toBe(0.5);
  expect(progressAt(1500, anchors, stops)).toBe(0.75);
  expect(progressAt(9000, anchors, stops)).toBe(1);
});

test('a screen is level when centred and tilts no further than one unit either way', () => {
  expect(tiltFor(250, 500, 1000)).toBe(0);
  expect(tiltFor(5000, 500, 1000)).toBe(1);
  expect(tiltFor(-5000, 500, 1000)).toBe(-1);
});
