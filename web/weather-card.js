import { esc } from './common.js';

const source = s => `<li><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.name)}</a> <small>checked ${esc(s.checked)}</small></li>`;
const figure = f => `<li><b>${esc(f.label)}</b><span>${esc(f.value)} ${esc(f.unit)}</span><small>${esc(f.source.name)}</small></li>`;

export function weatherCardHtml(card) {
  const cold = card.cold;
  return `<div class="wx"><p class="wx-notice">${esc(card.notice)}</p><h2>${esc(card.place.name)}, ${esc(card.dates.from)} to ${esc(card.dates.to)}</h2><ul class="wx-figures">${card.figures.map(figure).join('')}</ul><p class="wx-pack">${esc(card.packing.text)}<small>${esc(card.packing.source.name)}</small></p><h3>Cold-night plan</h3><p>For ${esc(cold.headcount)} people, ${cold.outdoor ? 'outdoor evening' : 'indoors'}.</p><ul class="wx-cold">${cold.figures.map(figure).join('')}</ul><h3>Sources</h3><ul class="wx-sources">${card.sources.map(source).join('')}</ul></div>`;
}

export const weatherSlot = card => `<div id="weatherslot">${card ? weatherCardHtml(card) : ''}</div>`;
