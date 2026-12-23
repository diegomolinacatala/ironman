import { AppleMaps } from 'expo-maps';
import { useMemo } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { decodePolyline, routeCamera } from '@/domain/route';
import { radius, useTheme } from '@/ui';

import { RouteMapStatic, type RouteMapProps } from './RouteMapStatic';

export type { RouteMapProps };

const ASPECT = 16 / 9;
/** expo-maps draws Apple Maps with SwiftUI's Map, which needs iOS 17. */
const hasAppleMaps = (): boolean => Number.parseInt(String(Platform.Version), 10) >= 17;

/**
 * The route on Apple Maps: free, no key, follows the phone's light or dark mode, and the athlete
 * can move and zoom it. Flags at the start and at the end.
 */
export function RouteMap({ polyline, sport }: RouteMapProps) {
  const theme = useTheme();
  const map = useMemo(() => {
    const points = polyline ? decodePolyline(polyline) : [];
    const camera = routeCamera(points, ASPECT);
    if (!camera) return null;
    const coordinates = points.map((p) => ({ latitude: p.lat, longitude: p.lng }));
    return { camera: { coordinates: { latitude: camera.lat, longitude: camera.lng }, zoom: camera.zoom }, coordinates };
  }, [polyline]);
  if (!hasAppleMaps()) return <RouteMapStatic polyline={polyline} sport={sport} />;
  if (!map) return null;
  const color = theme.sport(sport).base;
  const last = map.coordinates[map.coordinates.length - 1];
  return (
    <View style={[styles.box, { backgroundColor: theme.colors.surfaceAlt }]} accessibilityLabel="Mapa del recorrido">
      <AppleMaps.View
        style={StyleSheet.absoluteFill}
        cameraPosition={map.camera}
        polylines={[{ id: 'route', coordinates: map.coordinates, color, width: 4 }]}
        markers={[
          { id: 'start', coordinates: map.coordinates[0], title: 'Salida', systemImage: 'flag', tintColor: color },
          { id: 'end', coordinates: last, title: 'Llegada', systemImage: 'flag.checkered', tintColor: color },
        ]}
        uiSettings={{ compassEnabled: false, myLocationButtonEnabled: false, scaleBarEnabled: false, togglePitchEnabled: false }}
        properties={{ isMyLocationEnabled: false, isTrafficEnabled: false, selectionEnabled: false }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { aspectRatio: ASPECT, borderRadius: radius.md, overflow: 'hidden' },
});
