import { AppleMaps } from 'expo-maps';
import { useMemo } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { routeCamera, type LatLng } from '@/domain/route';
import { radius, useTheme } from '@/ui';

import { REST_COLOR, ROUTE_EDGE, ROUTE_INK, RouteMapStatic, routePoints, type RouteMapProps } from './RouteMapStatic';

export type { RouteMapProps };

const ASPECT = 16 / 9;
/** expo-maps draws Apple Maps with SwiftUI's Map, which needs iOS 17. */
export const hasAppleMaps = (): boolean => Number.parseInt(String(Platform.Version), 10) >= 17;

const coordinatesOf = (points: readonly LatLng[]) => points.map((p) => ({ latitude: p.lat, longitude: p.lng }));
/** By value: the enums are not there in a build without the native map. */
const SATELLITE = { mapType: 'HYBRID' as AppleMaps.MapType, elevation: 'REALISTIC' as AppleMaps.MapStyleElevation };

/**
 * The route on Apple Maps: free, no key, follows the phone's light or dark mode, and the athlete
 * can move and zoom it. Flags at the start and at the end.
 */
export function RouteMap(props: RouteMapProps) {
  const { polyline, sport, lines, highlights, label = 'Mapa del recorrido', stretch, cursor, satellite = false, size } = props;
  const aspect = size ? size.width / size.height : ASPECT;
  const theme = useTheme();
  const map = useMemo(() => {
    const points = routePoints(polyline);
    const camera = routeCamera(points, aspect);
    if (!camera) return null;
    return {
      camera: { coordinates: { latitude: camera.lat, longitude: camera.lng }, zoom: camera.zoom },
      coordinates: coordinatesOf(points),
    };
  }, [polyline, aspect]);
  const color = theme.sport(sport).base;
  const dark = theme.colors.scheme === 'dark';
  // Told apart by more than the width: the darker purple on the light map, a lighter grey on the dark one.
  const strong = dark ? color : theme.sport(sport).deep;
  const rest = dark ? theme.colors.textMuted : REST_COLOR;
  const route = useMemo(() => {
    if (!map) return [];
    const whole = { id: 'route', coordinates: map.coordinates };
    const edge = { ...whole, id: 'edge', color: ROUTE_EDGE, width: 7 };
    if (highlights?.length) {
      return [{ ...whole, color: rest, width: 4 }, ...highlights.map((h, i) => ({ id: `part-${i}`, coordinates: coordinatesOf(h), color: strong, width: 7 }))];
    }
    if (!lines) return [edge, { ...whole, color, width: 4 }];
    return [edge, ...lines.map((l) => ({ id: l.id, coordinates: coordinatesOf(l.points), color: l.color, width: 4 }))];
  }, [map, lines, highlights, color, rest, strong]);
  if (!hasAppleMaps()) return <RouteMapStatic {...props} />;
  if (!map) return null;
  const last = map.coordinates[map.coordinates.length - 1];
  const read = stretch ? coordinatesOf(stretch) : null;
  return (
    <View style={[size ?? styles.card, styles.box, { backgroundColor: theme.colors.surfaceAlt }]} accessibilityLabel={label}>
      <AppleMaps.View
        style={StyleSheet.absoluteFill}
        cameraPosition={map.camera}
        polylines={read ? [...route, { id: 'stretch-edge', coordinates: read, color: ROUTE_EDGE, width: 9 }, { id: 'stretch', coordinates: read, color: ROUTE_INK, width: 5 }] : route}
        markers={[
          { id: 'start', coordinates: map.coordinates[0], title: 'Salida', systemImage: 'flag', tintColor: color },
          { id: 'end', coordinates: last, title: 'Llegada', systemImage: 'flag.checkered', tintColor: color },
          // A marker, not a circle: a circle is measured in metres and would cover the route when zooming in.
          ...(cursor ? [{ id: 'cursor', coordinates: { latitude: cursor.lat, longitude: cursor.lng }, systemImage: 'circle.fill', tintColor: ROUTE_INK }] : []),
        ]}
        uiSettings={{ compassEnabled: false, myLocationButtonEnabled: false, scaleBarEnabled: false, togglePitchEnabled: satellite }}
        properties={{ isMyLocationEnabled: false, isTrafficEnabled: false, selectionEnabled: false, ...(satellite ? SATELLITE : {}) }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { overflow: 'hidden' },
  card: { aspectRatio: ASPECT, borderRadius: radius.md },
});
