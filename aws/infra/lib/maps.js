export const ROUTE_ACTIONS = ['geo-routes:CalculateRoutes', 'geo-routes:CalculateRouteMatrix'], PLACE_ACTIONS = ['geo-places:Geocode'];

export const provider = (stack, service) => `arn:${stack.partition}:${service}:${stack.region}::provider/default`;

export function canFindWay(stack, can, role) {
  can(role, ROUTE_ACTIONS, provider(stack, 'geo-routes'));
  can(role, PLACE_ACTIONS, provider(stack, 'geo-places'));
}

export function addMaps(stack, { can }) {
  canFindWay(stack, can, stack.api);
}
