export function fakeGeo(answer = ask => ({ OptimizedWaypoints: [{ Id: 'Origin' }, ...(ask.Waypoints || []).slice().reverse()], Distance: 12000, Duration: 1800 })) {
  const geo = { asked: [], async send(command) { geo.asked.push(command.input); return answer(command.input); } };
  return geo;
}

export const PLACES = { 'Station A': [80.9, 26.8], 'Airport B': [80.88, 26.76], venue: [80.95, 26.85], 'Hotel C': [80.93, 26.84], 'Hotel D': [80.97, 26.86] };
export const at = (id, arr, more = {}) => ({ id, size: 2, arr, drop: 'Station A', ...more });
