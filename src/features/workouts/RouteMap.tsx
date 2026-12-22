import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { decodePolyline, routeDrawing } from '@/domain/route';
import type { Sport } from '@/domain/types';
import { radius, useTheme } from '@/ui';

const WIDTH = 320;
const HEIGHT = 180;

export interface RouteMapProps {
  /** Encoded polyline (`workout_routes`); nothing is drawn without one. */
  polyline: string | null | undefined;
  sport: Sport;
}

/**
 * The trace of the route in the sport's colour: hollow dot at the start, filled at the end.
 * No base map: no tiles, no key, no cost, the same on iOS and web.
 */
export function RouteMap({ polyline, sport }: RouteMapProps) {
  const theme = useTheme();
  const drawing = useMemo(() => (polyline ? routeDrawing(decodePolyline(polyline), WIDTH, HEIGHT, 16) : null), [polyline]);
  if (!drawing) return null;
  const color = theme.sport(sport).base;
  return (
    <View style={[styles.box, { backgroundColor: theme.colors.surfaceAlt }]} accessible accessibilityRole="image" accessibilityLabel="Mapa del recorrido" testID="route-map">
      <Svg width="100%" height="100%" viewBox={`0 0 ${WIDTH} ${HEIGHT}`}>
        <Path d={drawing.d} stroke={color} strokeWidth={3} fill="none" strokeLinejoin="round" strokeLinecap="round" />
        <Circle cx={drawing.start.x} cy={drawing.start.y} r={4} fill={theme.colors.surfaceAlt} stroke={color} strokeWidth={2} />
        <Circle cx={drawing.end.x} cy={drawing.end.y} r={4.5} fill={color} />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { aspectRatio: WIDTH / HEIGHT, borderRadius: radius.md, overflow: 'hidden' },
});
