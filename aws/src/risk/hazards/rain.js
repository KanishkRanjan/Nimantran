import { alertFinding, noFeed, worst } from './alerts.js';
import { historyFinding } from './history.js';

export const name = 'heavy rain', label = 'heavy rain and flood alerts, rain history';
const words = rules => `at least ${rules.heavyRainMm} mm of rain, IMD's "heavy rain"`;

export const check = (leg, ctx) => [worst([alertFinding(name, ['rain', 'flood'], leg, ctx), historyFinding(name, 'heavyRain', words, leg, ctx)]), noFeed(name, ctx)];
