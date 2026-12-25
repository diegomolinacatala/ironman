/** The map of a route. iOS has its own file (Apple Maps, `RouteMap.ios.tsx`); everything else gets the still image. */
export { RouteMapStatic as RouteMap, type RouteMapProps } from './RouteMapStatic';

/** Only Apple Maps has the aerial photo. */
export const hasAppleMaps = (): boolean => false;
