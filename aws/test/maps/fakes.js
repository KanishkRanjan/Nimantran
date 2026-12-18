import { metres } from '../../src/maps/directions.js';

export const STATION_ROAD = [73.705, 24.594], LAKE_ROAD = [73.698, 24.606];

export function fakeRoutes({ broken = false } = {}) {
  const calls = [];
  return {
    calls,
    async send(c) {
      calls.push({ name: c.constructor.name, input: c.input });
      const at = ([lng, lat]) => ({ lat, lng });
      if (c.constructor.name === 'CalculateRouteMatrixCommand') {
        const from = at(c.input.Origins[0].Position);
        return { RouteMatrix: [c.input.Destinations.map(d => broken ? { Error: 'NoRoute' } : { Duration: Math.round(metres(from, at(d.Position)) / 10), Distance: Math.round(metres(from, at(d.Position))) })] };
      }
      if (c.constructor.name === 'CalculateRoutesCommand') return { Routes: [{ Legs: [{ Geometry: { LineString: [c.input.Origin, c.input.Destination] } }] }] };
      throw new Error('unexpected ' + c.constructor.name);
    }
  };
}

export function fakePlaces(known = {}) {
  const calls = [];
  return { calls, async send(c) { calls.push(c.input); const p = known[c.input.QueryText]; return { ResultItems: p ? [{ Position: p }] : [] }; } };
}
