import { useMemo } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { decodePolyline, routeDrawing } from '@/domain/route';
import type { Sport } from '@/domain/types';
import { useChartWidth } from '@/features/progress/useChartWidth';
import { Text, radius, useTheme } from '@/ui';

const ASPECT = 16 / 9;
/** OpenStreetMap's own tile server: free, no key; its usage policy asks for attribution and an app-identifying User-Agent. */
const TILE_URL = 'https://tile.openstreetmap.org';
const TILE_HEADERS = { 'User-Agent': 'RoadTo/1.0 (+https://diegomolinacatala.github.io/ironman/)' };

export interface RouteMapProps {
  /** Encoded polyline (`workout_routes`); nothing is drawn without one. */
  polyline: string | null | undefined;
  sport: Sport;
}

/**
 * The route over a street map: OpenStreetMap tiles as plain images with the trace on top in the
 * sport's colour (hollow dot at the start, filled at the end). A still image, like the map of a
 * feed card, with no map library: what web and an iPhone older than iOS 17 show (`RouteMap`). Without connection the
 * trace stays on a plain background.
 */
export function RouteMapStatic({ polyline, sport }: RouteMapProps) {
  const theme = useTheme();
  const { width, onLayout } = useChartWidth();
  const points = useMemo(() => (polyline ? decodePolyline(polyline) : []), [polyline]);
  const height = Math.round(width / ASPECT);
  const drawing = useMemo(() => (width > 0 ? routeDrawing(points, width, height, 24) : null), [points, width, height]);
  if (points.length < 2) return null;
  const color = theme.sport(sport).deep;
  return (
    <View
      onLayout={onLayout}
      style={[styles.box, { backgroundColor: theme.colors.surfaceAlt }]}
      accessible
      accessibilityRole="image"
      accessibilityLabel="Mapa del recorrido">
      {drawing ? (
        <>
          {drawing.tiles.map((t) => (
            <Image
              key={`${t.z}/${t.x}/${t.y}/${t.left}`}
              source={{ uri: `${TILE_URL}/${t.z}/${t.x}/${t.y}.png`, headers: TILE_HEADERS }}
              style={{ position: 'absolute', left: t.left, top: t.top, width: drawing.tileSize, height: drawing.tileSize }}
            />
          ))}
          <Svg width={width} height={height} style={StyleSheet.absoluteFill}>
            <Path d={drawing.d} stroke="#FFFFFF" strokeWidth={6} fill="none" strokeLinejoin="round" strokeLinecap="round" />
            <Path d={drawing.d} stroke={color} strokeWidth={3.5} fill="none" strokeLinejoin="round" strokeLinecap="round" />
            <Circle cx={drawing.start.x} cy={drawing.start.y} r={5} fill="#FFFFFF" stroke={color} strokeWidth={2.5} />
            <Circle cx={drawing.end.x} cy={drawing.end.y} r={5.5} fill={color} stroke="#FFFFFF" strokeWidth={1.5} />
          </Svg>
          <View style={styles.credit}>
            <Text variant="caption" style={styles.creditText}>
              © OpenStreetMap
            </Text>
          </View>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { aspectRatio: ASPECT, borderRadius: radius.md, overflow: 'hidden' },
  credit: { position: 'absolute', right: 0, bottom: 0, backgroundColor: 'rgba(255,255,255,0.75)', paddingHorizontal: 4, borderTopLeftRadius: 4 },
  creditText: { color: '#333333', fontSize: 9, lineHeight: 12 },
});
