import { useMemo } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { decodePolyline, routeDrawing, type LatLng } from '@/domain/route';
import type { Sport } from '@/domain/types';
import { useChartWidth } from '@/features/progress/useChartWidth';
import { Text, radius, useTheme } from '@/ui';

const ASPECT = 16 / 9;
/** OpenStreetMap's own tile server: free, no key; its usage policy asks for attribution and an app-identifying User-Agent. */
const TILE_URL = 'https://tile.openstreetmap.org';
const TILE_HEADERS = { 'User-Agent': 'RoadTo/1.0 (+https://diegomolinacatala.github.io/ironman/)' };

/** The easy part of a proposed ride: grey reads on the light map in both schemes. */
export const REST_COLOR = '#6B707B';

export function routePoints(line: RouteMapProps['polyline']): readonly LatLng[] {
  return typeof line === 'string' ? decodePolyline(line) : (line ?? []);
}

export interface RouteMapProps {
  /** Encoded polyline (`workout_routes`) or the points themselves; nothing is drawn without one. */
  polyline: string | null | undefined | readonly LatLng[];
  sport: Sport;
  /** Stretches that stand out (the intervals of a proposed ride): the rest of the line turns grey and thinner. */
  highlights?: readonly (readonly LatLng[])[];
  /** What VoiceOver says of the map. */
  label?: string;
}

/**
 * The route over a street map: OpenStreetMap tiles as plain images with the trace on top in the
 * sport's colour (hollow dot at the start, filled at the end). A still image, like the map of a
 * feed card, with no map library: what web and an iPhone older than iOS 17 show (`RouteMap`). Without connection the
 * trace stays on a plain background.
 */
export function RouteMapStatic({ polyline, sport, highlights, label = 'Mapa del recorrido' }: RouteMapProps) {
  const theme = useTheme();
  const { width, onLayout } = useChartWidth();
  const points = useMemo(() => routePoints(polyline), [polyline]);
  const height = Math.round(width / ASPECT);
  const drawing = useMemo(() => (width > 0 ? routeDrawing(points, width, height, 24, highlights) : null), [points, width, height, highlights]);
  if (points.length < 2) return null;
  const deep = theme.sport(sport).deep;
  const color = drawing?.parts.length ? REST_COLOR : deep;
  return (
    <View
      onLayout={onLayout}
      style={[styles.box, { backgroundColor: theme.colors.surfaceAlt }]}
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}>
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
            {drawing.parts.map((d, i) => (
              <Path key={i} d={d} stroke={deep} strokeWidth={6} fill="none" strokeLinejoin="round" strokeLinecap="round" />
            ))}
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
