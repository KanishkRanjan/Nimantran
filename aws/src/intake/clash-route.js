import { GeoRoutesClient, CalculateRoutesCommand } from '@aws-sdk/client-geo-routes';

let routes;
export const io = { get routes() { return routes ||= new GeoRoutesClient({}); }, set routes(v) { routes = v; } };

export const OFFSET = '+05:30';

export async function driveSeconds(from, to, departLocal, offset = OFFSET) {
  const { Routes = [] } = await io.routes.send(new CalculateRoutesCommand({
    Origin: [from.lon, from.lat], Destination: [to.lon, to.lat], TravelMode: 'Car', DepartureTime: departLocal + ':00' + offset
  }));
  const seconds = Routes[0]?.Summary?.Duration;
  if (!Number.isFinite(seconds)) throw new Error('No route between the two venues');
  return seconds;
}
