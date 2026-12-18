import { alertFinding, noFeed, worst } from './alerts.js';
import { historyFinding } from './history.js';

export const name = 'snow and ice', label = 'snow, ice and avalanche alerts, snow history';
const words = rules => `${rules.snowCm} cm or more of snow`;

export const check = (leg, ctx) => [worst([alertFinding(name, ['snow'], leg, ctx), historyFinding(name, 'snow', words, leg, ctx)]), noFeed(name, ctx)];
