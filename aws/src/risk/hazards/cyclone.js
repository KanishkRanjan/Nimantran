import { alertFinding, noFeed, worst } from './alerts.js';

export const name = 'cyclone', label = 'cyclone alerts';

export const check = (leg, ctx) => [worst([alertFinding(name, ['cyclone'], leg, ctx)]), noFeed(name, ctx)];
