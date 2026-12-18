export const OPTIMIZE = 'geo-routes:OptimizeWaypoints';

export function addPickups(stack, { can }) {
  const provider = stack.formatArn({ service: 'geo-routes', account: '', resource: 'provider', resourceName: 'default' });
  can(stack.api, [OPTIMIZE], provider);
}
