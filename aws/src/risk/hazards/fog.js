import { fogCheck, CHECKED } from '../../../../web/fog.js';
import { alertFinding, noFeed, worst } from './alerts.js';

export const name = 'fog', label = 'railway fog cancellation list and dense fog alerts';
const LEVEL = { cancelled: 'high', shortened: 'high', possible: 'medium' };
const SAY = { cancelled: 'is on the railways’ fog cancellation list for this date', shortened: 'is cut short on this date for fog', possible: 'may be cancelled for fog: it depends on the day it left its first station' };

function list(leg) {
  const hit = fogCheck(leg);
  if (!hit) return null;
  const what = hit.status === 'possible' && hit.kind === 'shortened' ? 'may be cut short for fog: it depends on the day it left its first station' : SAY[hit.status];
  const cut = hit.cut && hit.status !== 'possible' ? ` (${hit.cut})` : '';
  return { hazard: name, level: LEVEL[hit.status], reason: `Train ${hit.number} ${what}${cut}. Check NTES or call 139.`, source: { name: 'Fog cancellation list, from reports of railway notices', url: hit.source, checked: CHECKED } };
}

export const check = (leg, ctx) => [worst([list(leg), alertFinding(name, ['fog'], leg, ctx)]), noFeed(name, ctx)];
