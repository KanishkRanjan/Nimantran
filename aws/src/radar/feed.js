import { istText } from './rules.js';

export const FEED_NAME = 'Simulated waitlist feed';
const HOUR = 3_600_000;

const STATUS = {
  '90101': { state: 'WL', position: 14 },
  '90102': { state: 'CNF' },
  '90103': { state: 'RAC', position: 3 }
};

const ALTERNATIVES = [
  { mode: 'train', number: '90201', after: 2, takes: 11 },
  { mode: 'train', number: '90202', after: 5, takes: 9 },
  { mode: 'bus', number: 'ZB301', after: 1, takes: 14 },
  { mode: 'flight', number: 'ZZ401', after: 3, takes: 2 }
];

const at = (dep, hours) => istText(Date.parse(dep + ':00+05:30') + hours * HOUR).slice(0, 16);

export function status(trip) {
  const known = STATUS[trip?.number];
  return { ...(known || { state: 'unknown' }), simulated: true, source: FEED_NAME };
}

export function alternatives(trip) {
  return ALTERNATIVES.map(({ mode, number, after, takes }) => ({ mode, number, dep: at(trip.dep, after), arr: at(trip.dep, after + takes), simulated: true }));
}
