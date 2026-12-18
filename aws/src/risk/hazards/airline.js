export const name = 'airline cancellations', label = 'airline cancellation rate (DGCA)';
export const applies = leg => leg.mode === 'flight';
export const HIGH_RATE = 3, MEDIUM_RATE = 1.5;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const monthName = key => `${MONTHS[Number(key.slice(5, 7)) - 1]} ${key.slice(0, 4)}`;

export const airlineCode = leg => String(leg.airline || leg.number?.match(/^([A-Z0-9]{2})(?=\d)/i)?.[1] || '').toUpperCase();

function latest(table, code, now) {
  const today = new Date(now).toISOString().slice(0, 7);
  return Object.keys(table.months).filter(k => k < today && table.months[k].rates[code] !== undefined).sort().at(-1);
}

export function check(leg, { now, data }) {
  if (leg.mode !== 'flight') return null;
  const table = data.airlines, code = airlineCode(leg);
  const missing = why => ({ hazard: name, level: 'missing', reason: why, source: { name: table?.name || 'DGCA monthly domestic traffic data', url: table?.url || 'https://www.dgca.gov.in/', checked: table?.checked || null } });
  if (!table) return missing('No airline cancellation figures were loaded.');
  const month = latest(table, code, now);
  if (!month) return missing(`No DGCA cancellation figure for airline ${code || 'unknown'}.`);
  const row = table.months[month], rate = row.rates[code], label = table.airlines?.[code] || code;
  const level = rate >= HIGH_RATE ? 'high' : rate >= MEDIUM_RATE ? 'medium' : 'low';
  return { hazard: name, level, reason: `${label} cancelled ${rate}% of its domestic flights in ${monthName(month)} (DGCA).`, source: { name: row.name, url: row.url, checked: table.checked } };
}
