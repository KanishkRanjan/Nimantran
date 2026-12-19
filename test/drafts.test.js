import test from 'node:test';
import assert from 'node:assert/strict';
import { waitingDraft, draftBanner } from '../web/drafts.js';

const guests = [{ id: 'g1', size: 2 }, { id: 'g2', size: 3 }, { id: 'g3', size: 1 }];
const draft = { id: 'r1', status: 'draft', key: 'train|14541|2026-12-21', affected: ['g1', 'g2'], options: [{ id: 'o1', label: 'train 90201 (simulated)' }, { id: 'o2', label: 'bus <ZB301>' }] };

test('a draft made by the re-plan workflow is offered to the hosts, simulated labels and all', () => {
  assert.equal(waitingDraft([{ status: 'approved' }, draft]), draft);
  const html = draftBanner(draft, guests, k => k.split('|')[1]);
  assert.match(html, /2 households, 5 people, on 14541/);
  assert.match(html, /train 90201 \(simulated\)/);
  assert.match(html, /bus &lt;ZB301&gt;/);
  assert.match(html, /Nobody is told until you approve it/);
  assert.match(html, /data-do="review"/);
});

test('with no draft waiting there is no banner', () => {
  assert.equal(waitingDraft([{ status: 'approved' }]), null);
  assert.equal(draftBanner(null, guests, String), '');
});
