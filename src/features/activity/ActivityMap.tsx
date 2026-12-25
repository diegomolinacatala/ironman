import { useMemo, useState } from 'react';
import { Modal, ScrollView, StyleSheet, View, type LayoutRectangle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { routeTrack } from '@/domain/route';
import type { ActivityStreams, Sport } from '@/domain/types';
import { RouteMap, hasAppleMaps } from '@/features/workouts/RouteMap';
import { ModalCancel } from '@/features/workouts/ModalClose';
import { Chip, IconButton, Text, gutter, radius, space, useTheme } from '@/ui';

import { colouredLines, mapStyles, placeOnTrack, rangeOf, readOnTrack, shades, type MapStyle } from './mapModel';
import { hasDistance, spoken, type Focus, type SeriesModel } from './streamModel';

export interface ActivityMapProps {
  polyline: string | null | undefined;
  sport: Sport;
  /** A friend's track: at least 200 m left out at both ends. */
  cut: boolean;
  streams?: ActivityStreams | null;
  models: readonly SeriesModel[];
  focus: Focus | null;
}

/** The route, its line coloured by what the athlete picks, and the place being read on the charts. */
export function ActivityMap({ polyline, sport, cut, streams, models, focus }: ActivityMapProps) {
  const theme = useTheme();
  const [key, setKey] = useState<MapStyle['key'] | null>(null);
  const [satellite, setSatellite] = useState(false);
  const [full, setFull] = useState(false);
  /** Room of the map on its own screen. */
  const [room, setRoom] = useState<LayoutRectangle | null>(null);
  const insets = useSafeAreaInsets();
  const track = useMemo(() => (polyline ? routeTrack(polyline) : null), [polyline]);
  const ramp = useMemo(() => shades(theme.sport(sport).base), [theme, sport]);
  const metres = streams && hasDistance(streams) ? streams.distanceM : undefined;
  const styles_ = useMemo(() => (streams && metres ? mapStyles(models, streams) : []), [models, streams, metres]);
  const style = styles_.find((s) => s.key === key) ?? null;
  const place = useMemo(() => (track && metres ? placeOnTrack(metres[metres.length - 1], track, cut) : null), [track, metres, cut]);
  const lines = useMemo(() => (style && track && metres && place ? colouredLines(track, place, metres, style.values, ramp) : null), [style, track, metres, place, ramp]);
  if (!track || track.points.length < 2) return null;
  const read = focus && metres && place ? readOnTrack(track, place, metres, focus) : {};
  const [lo, hi] = style ? rangeOf(style.values) : [0, 0];
  const canSatellite = hasAppleMaps();
  const map = (size?: { width: number; height: number }) => (
    <RouteMap polyline={polyline} sport={sport} lines={lines} stretch={read.stretch} cursor={read.cursor} satellite={satellite} size={size} />
  );
  const tools = (
    <>
      {style ? (
        <View style={styles.legend} accessible accessibilityLabel={`Línea por ${style.title.toLowerCase()}, de ${spoken(style.read(lo))} a ${spoken(style.read(hi))}`}>
          <Text variant="caption">{style.title}</Text>
          <Text variant="caption" color="textMuted" style={styles.number}>
            {style.read(lo).value}
          </Text>
          <View style={styles.ramp}>
            {ramp.map((c) => (
              <View key={c} style={[styles.shade, { backgroundColor: c }]} />
            ))}
          </View>
          <Text variant="caption" color="textMuted" style={styles.number}>
            {`${style.read(hi).value} ${style.read(hi).unit}`}
          </Text>
        </View>
      ) : null}
      {styles_.length > 0 || canSatellite ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.bleed} contentContainerStyle={styles.chips} accessibilityLabel="Color de la línea">
          {styles_.map((s) => (
            <Chip key={s.key} label={s.title} selected={s.key === key} onPress={() => setKey(s.key === key ? null : s.key)} />
          ))}
          {canSatellite ? <Chip label="Satélite" selected={satellite} onPress={() => setSatellite((v) => !v)} /> : null}
        </ScrollView>
      ) : null}
    </>
  );
  return (
    <View style={styles.block}>
      <View>
        {map()}
        <View style={styles.expand}>
          <IconButton icon="expand" variant="filled" size={36} accessibilityLabel="Mapa a pantalla completa" onPress={() => setFull(true)} />
        </View>
      </View>
      {tools}
      {/* Full screen, not a sheet: a drag on the map must never close it. */}
      <Modal visible={full} presentationStyle="fullScreen" animationType="none" onRequestClose={() => setFull(false)}>
        <View style={[styles.full, { backgroundColor: theme.colors.bg, paddingTop: insets.top, paddingBottom: insets.bottom + space.md }]}>
          <View style={styles.bar}>
            <ModalCancel label="Cerrar" onPress={() => setFull(false)} />
          </View>
          <View style={styles.room} onLayout={(e) => setRoom(e.nativeEvent.layout)}>
            {room ? map({ width: Math.round(room.width), height: Math.round(room.height) }) : null}
          </View>
          <View style={styles.tools}>{tools}</View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: space.md },
  expand: { position: 'absolute', top: space.sm, right: space.sm },
  full: { flex: 1 },
  bar: { paddingHorizontal: gutter, alignItems: 'flex-start' },
  room: { flex: 1 },
  tools: { gap: space.md, paddingHorizontal: gutter, paddingTop: space.md },
  bleed: { marginHorizontal: -gutter },
  chips: { gap: space.sm, paddingHorizontal: gutter, paddingVertical: 5 },
  legend: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  /** On the same white edge the line has over the map. */
  ramp: { flex: 1, flexDirection: 'row', backgroundColor: '#FFFFFF', padding: 2, gap: 2, borderRadius: radius.sm },
  shade: { flex: 1, height: 8, borderRadius: 4 },
  number: { fontVariant: ['tabular-nums'] },
});
