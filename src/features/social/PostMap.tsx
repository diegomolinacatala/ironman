import { useMemo } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { decodePolyline, routeDrawing } from '@/domain/route';
import type { Sport } from '@/domain/types';
import { useChartWidth } from '@/features/progress/useChartWidth';
import { RouteMap } from '@/features/workouts/RouteMap';
import { radius, useTheme } from '@/ui';

const ASPECT = 16 / 9;
/** Below iOS 17 `RouteMap` draws tiles of OpenStreetMap, whose policy bans feeding a whole feed from them. */
const hasMap = Platform.OS === 'web' || (Platform.OS === 'ios' && Number.parseInt(String(Platform.Version), 10) >= 17);

/**
 * The route of a card. Only the cards on screen (`live`) get the street map: the rest keep the bare
 * trace, so scrolling asks for no tiles and holds no native maps. It never catches a touch.
 */
export function PostMap({ polyline, sport, live }: { polyline: string; sport: Sport; live: boolean }) {
  const theme = useTheme();
  const { width, onLayout } = useChartWidth();
  const points = useMemo(() => decodePolyline(polyline), [polyline]);
  const height = Math.round(width / ASPECT);
  const drawing = useMemo(() => (width > 0 ? routeDrawing(points, width, height, 24) : null), [points, width, height]);
  if (points.length < 2) return null;
  return (
    <View onLayout={onLayout} pointerEvents="none" style={[styles.box, { backgroundColor: theme.colors.surfaceAlt }]} accessible accessibilityRole="image" accessibilityLabel="Mapa del recorrido">
      {live && hasMap ? (
        <RouteMap polyline={polyline} sport={sport} />
      ) : drawing ? (
        <Svg width={width} height={height}>
          <Path d={drawing.d} stroke={theme.sport(sport).base} strokeWidth={3.5} fill="none" strokeLinejoin="round" strokeLinecap="round" />
        </Svg>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { aspectRatio: ASPECT, borderRadius: radius.md, overflow: 'hidden' },
});
