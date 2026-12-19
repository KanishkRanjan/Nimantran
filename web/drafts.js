import { esc, count } from './common.js';

const people = l => l.reduce((n, g) => n + g.size, 0);

export const waitingDraft = replans => replans.find(r => r.status === 'draft') ?? null;

export function draftBanner(draft, guests, tripName) {
  if (!draft) return '';
  const affected = draft.affected.map(id => guests.find(g => g.id === id)).filter(Boolean);
  const routes = draft.options.map(o => esc(o.label)).join(', ');
  return `<section class="welcome draft"><div><h2>A new travel plan is waiting for you</h2><p>${count(affected.length, 'household')}, ${people(affected)} people, on ${esc(tripName(draft.key))}. Routes: ${routes}. Nobody is told until you approve it.</p></div><button class="btn solid" type="button" data-do="review">Review the plan</button></section>`;
}
