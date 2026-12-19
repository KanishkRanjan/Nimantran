export const place = (placeId, label, lon, lat) => ({ placeId, label, lon, lat });
export const NEELKAMAL = place('place-udaipur-1', 'Neelkamal Lawns, Fatehpura Road, Udaipur 313001, India', 73.6833, 24.6);
export const LAKEVIEW = place('place-udaipur-2', 'Lakeview Hall, Pichola Road, Udaipur 313001, India', 73.68, 24.57);
export const JAIPUR_HALL = place('place-jaipur-1', 'Gulmohar Vatika, Civil Lines, Jaipur 302006, India', 75.79, 26.9);
export const LUCKNOW_HALL = place('place-lucknow-1', 'Rangoli Banquet, Gomti Nagar, Lucknow 226010, India', 81.0, 26.85);

export const entry = (eventId, title, start, end, where) => ({ eventId, title, start, end, venue: where.label.split(',')[0], place: where, confidence: { title: 1, start: 1, end: 1, venue: 1 }, review: false });

export const ROHIT = [
  entry('card-sangeet', 'Sangeet', '2026-12-27T18:00', '2026-12-27T23:00', NEELKAMAL),
  entry('card-reception', 'Reception', '2026-12-27T19:00', '2026-12-27T22:00', LAKEVIEW),
  entry('card-mehendi', 'Mehendi', '2026-12-28T11:00', '2026-12-28T14:00', JAIPUR_HALL)
];

export class FakeRoutes {
  constructor(seconds = ({ hour }) => (hour >= 17 ? 2700 : 1500)) { this.seconds = seconds; this.asked = []; }
  async send(cmd) {
    if (cmd.constructor.name !== 'CalculateRoutesCommand') throw new Error('FakeRoutes does not know ' + cmd.constructor.name);
    const input = cmd.input; this.asked.push(input);
    const hour = Number(input.DepartureTime.slice(11, 13)) + Number(input.DepartureTime.slice(14, 16)) / 60;
    const duration = this.seconds({ hour, input });
    return { Routes: duration === null ? [] : [{ Summary: { Duration: duration, Distance: 21000 } }] };
  }
}
