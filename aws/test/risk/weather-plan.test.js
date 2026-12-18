import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blankets, heaters, packing } from '../../src/risk/weather-plan.js';

test('blankets: two each below 5°C, one each below 12°C, none above, plus ten percent spare', () => {
  assert.equal(blankets(100, 4.9), 220);
  assert.equal(blankets(100, 5), 110);
  assert.equal(blankets(100, 11.9), 110);
  assert.equal(blankets(100, 12), 0);
  assert.equal(blankets(7, 3), 16);
  assert.equal(blankets(0, -2), 0);
});

test('outdoor heaters: one per 10, 15 or 25 guests as the cold night warms, none indoors', () => {
  assert.equal(heaters(120, 2.6, true), 12);
  assert.equal(heaters(120, 5, true), 8);
  assert.equal(heaters(120, 10, true), 5);
  assert.equal(heaters(120, 15, true), 0);
  assert.equal(heaters(121, 2, true), 13);
  assert.equal(heaters(120, 2, false), 0);
  assert.equal(heaters(0, 2, true), 0);
});

test('the packing tip quotes the figures it is based on', () => {
  const tip = packing({ dayHigh: 17.6, coldNight: 2.6, rainyDays: 10 });
  assert.match(tip, /2\.6°C: pack a heavy coat/);
  assert.match(tip, /17\.6°C, so keep a warm layer/);
  assert.doesNotMatch(tip, /umbrella/);
});

test('the packing tip changes with the cold, the day and the rain', () => {
  assert.match(packing({ dayHigh: 24, coldNight: 8, rainyDays: 0 }), /warm jacket or shawl.*layers you can take off/);
  assert.match(packing({ dayHigh: 24, coldNight: 14, rainyDays: 0 }), /light jacket or stole/);
  assert.match(packing({ dayHigh: 30, coldNight: 20, rainyDays: 0 }), /light clothes are fine/);
  assert.match(packing({ dayHigh: 24, coldNight: 14, rainyDays: 20 }), /about 20% of days: carry an umbrella/);
});
