export const name = 'waitlist', label = 'waitlist position (simulated feed)';
export const applies = leg => !!leg.booking && leg.booking.status !== 'confirmed';
export const LONG_WAIT = 20;
export const SIMULATED = { name: 'Simulated waitlist feed, demo only, not a real PNR', url: 'https://github.com/KanishkRanjan/Nimantran/blob/main/aws/src/risk/README.md#waitlist', checked: null };

export function check(leg) {
  const b = leg.booking;
  if (!b || b.status === 'confirmed') return null;
  const tag = b.simulated ? ' (simulated)' : '';
  if (b.status === 'rac') return { hazard: name, level: 'low', reason: `Ticket is RAC${tag}: a shared berth until the chart is made.`, source: SIMULATED };
  if (b.status !== 'waitlist' || !Number.isInteger(b.position) || b.position < 1) return { hazard: name, level: 'missing', reason: 'Booking status was given without a waitlist position.', source: SIMULATED };
  return { hazard: name, level: b.position >= LONG_WAIT ? 'high' : 'medium', reason: `Ticket is waitlisted at position ${b.position}${tag}. It may not be confirmed.`, source: SIMULATED };
}
