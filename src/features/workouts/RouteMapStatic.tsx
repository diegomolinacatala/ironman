import { useMemo } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { decodePolyline, pathOf, routeDrawing, type LatLng } from '@/domain/route';
import type { Sport } from '@/domain/types';
import { useChartWidth } from '@/features/progress/useChartWidth';
import { Text, radius, useTheme } from '@/ui';

const ASPECT = 16 / 9;
/** OpenStreetMap's own tile server: free, no key; its usage policy asks for attribution and an app-identifying User-Agent. */
const TILE_URL = 'https://tile.openstreetmap.org';
const TILE_HEADERS = { 'User-Agent': 'RoadTo/1.0 (+https://diegomolinacatala.github.io/ironman/)' };

/** Edge of the line: it reads over any map, light or dark. */
export const ROUTE_EDGE = '#FFFFFF';
/** The place or the stretch being read, always over that edge. */
export const ROUTE_INK = '#0B0C0E';

/** The easy part of a proposed ride: grey reads on the light map in both schemes. */
export const REST_COLOR = '#6B707B';

export function routePoints(line: RouteMapProps['polyline']): readonly LatLng[] {
  return typeof line === 'string' ? decodePolyline(line) : (line ?? []);
}

export interface RouteLine {
  id: string;
  points: readonly LatLng[];
  color: string;
}

export interface RouteMapProps {
  /** Encoded polyline (`workout_routes`) or the points themselves; nothing is drawn without one. */
  polyline: string | null | undefined | readonly LatLng[];
  sport: Sport;
  /** The route in coloured pieces instead of the sport's colour. */
  lines?: readonly RouteLine[] | null;
  /** Stretches that stand out (the intervals of a proposed ride): the rest of the line turns grey and thinner. */
  highlights?: readonly (readonly LatLng[])[];
  /** What VoiceOver says of the map. */
  label?: string;
  /** The stretch being read on the charts. */
  stretch?: readonly LatLng[] | null;
  /** The point being read on the charts. */
  cursor?: LatLng | null;
  /** Aerial photo with relief instead of the street map (Apple Maps only). */
  satellite?: boolean;
  /** Fills exactly this box, edge to edge; a card as wide as its place otherwise. */
  size?: { width: number; height: number };
}

/**
 * The route over a street map: OpenStreetMap tiles as plain images with the trace on top in the
 * sport's colour (hollow dot at the start, filled at the end). A still image, like the map of a
 * feed card, with no map library: what web and an iPhone older than iOS 17 show (`RouteMap`). Without connection the
 * trace stays on a plain background.
 */
export function RouteMapStatic({ polyline, sport, lines, highlights = [], label = 'Mapa del recorrido', stretch, cursor, size }: RouteMapProps) {
  const theme = useTheme();
  const { width: placeWidth, onLayout } = useChartWidth();
  const width = size?.width ?? placeWidth;
  const points = useMemo(() => routePoints(polyline), [polyline]);
  const height = size?.height ?? Math.round(width / ASPECT);
  const drawing = useMemo(() => (width > 0 ? routeDrawing(points, width, height, 24) : null), [points, width, height]);
  if (points.length < 2) return null;
  const deep = theme.sport(sport).deep;
  const color = highlights.length > 0 ? REST_COLOR : deep;
  const at = cursor ? drawing?.project(cursor) : null;
  const pathThrough = (some: readonly LatLng[]) => (drawing ? pathOf(some.map(drawing.project)) : '');
  return (
    <View
      onLayout={onLayout}
      style={[size ?? styles.card, styles.box, { backgroundColor: theme.colors.surfaceAlt }]}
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
            <Path d={drawing.d} stroke={ROUTE_EDGE} strokeWidth={6} fill="none" strokeLinejoin="round" strokeLinecap="round" />
            {lines ? (
              lines.map((l) => <Path key={l.id} d={pathThrough(l.points)} stroke={l.color} strokeWidth={3.5} fill="none" strokeLinejoin="round" strokeLinecap="round" />)
            ) : (
              <Path d={drawing.d} stroke={color} strokeWidth={3.5} fill="none" strokeLinejoin="round" strokeLinecap="round" />
            )}
            {highlights.map((h, i) => (
              <Path key={i} d={pathThrough(h)} stroke={deep} strokeWidth={6} fill="none" strokeLinejoin="round" strokeLinecap="round" />
            ))}
            <Circle cx={drawing.start.x} cy={drawing.start.y} r={5} fill={ROUTE_EDGE} stroke={color} strokeWidth={2.5} />
            <Circle cx={drawing.end.x} cy={drawing.end.y} r={5.5} fill={color} stroke={ROUTE_EDGE} strokeWidth={1.5} />
            {stretch ? (
              <>
                <Path d={pathThrough(stretch)} stroke={ROUTE_EDGE} strokeWidth={8} fill="none" strokeLinejoin="round" strokeLinecap="round" />
                <Path d={pathThrough(stretch)} stroke={ROUTE_INK} strokeWidth={5} fill="none" strokeLinejoin="round" strokeLinecap="round" />
              </>
            ) : null}
            {at ? <Circle testID="route-cursor" cx={at.x} cy={at.y} r={7} fill={ROUTE_INK} stroke={ROUTE_EDGE} strokeWidth={3} /> : null}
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
  box: { overflow: 'hidden' },
  card: { aspectRatio: ASPECT, borderRadius: radius.md },
  credit: { position: 'absolute', right: 0, bottom: 0, backgroundColor: 'rgba(255,255,255,0.75)', paddingHorizontal: 4, borderTopLeftRadius: 4 },
  creditText: { color: '#333333', fontSize: 9, lineHeight: 12 },
});
