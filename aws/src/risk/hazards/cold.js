import { alertFinding, noFeed, worst } from './alerts.js';
import { historyFinding } from './history.js';

export const name = 'cold wave', label = 'cold wave alerts, cold night history';
export const COLD_SHARE = 0.25;
const words = (rules, terrain) => `a low of ${rules.coldMaxC[terrain]} °C or less, IMD's cold wave mark for ${terrain === 'hill' ? 'hills' : 'plains'}`;

export const check = (leg, ctx) => [worst([alertFinding(name, ['cold'], leg, ctx), historyFinding(name, 'cold', words, leg, ctx, COLD_SHARE)]), noFeed(name, ctx)];
