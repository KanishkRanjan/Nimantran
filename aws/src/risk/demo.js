export const DEMO_NOW = Date.parse('2026-12-20T10:00:00+05:30');

export const DEMO_ROUTES = [
  { id: 'r1', label: 'Double Decker train, Anand Vihar to Lucknow', mode: 'train', number: '12584', dep: '2026-12-26T06:00', arr: '2026-12-26T12:40', from: 'Delhi', to: 'Lucknow' },
  { id: 'r2', label: 'Morning flight, Delhi to Lucknow', mode: 'flight', airline: '6E', number: 'ZZ101', dep: '2026-12-26T09:10', arr: '2026-12-26T10:25', from: 'Delhi', to: 'Lucknow' },
  { id: 'r3', label: 'Overnight train, waitlisted', mode: 'train', number: 'ZZ201', dep: '2026-12-25T22:00', arr: '2026-12-26T07:30', from: 'Delhi', to: 'Lucknow', booking: { status: 'waitlist', position: 34, simulated: true } },
  { id: 'r4', label: 'Car on the expressway', mode: 'road', dep: '2026-12-26T05:00', arr: '2026-12-26T12:00', from: 'Delhi', to: 'Lucknow' }
];
