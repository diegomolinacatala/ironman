import { StyleSheet, View, useWindowDimensions } from 'react-native';

import type { Sport, ZoneTime } from '@/domain/types';
import { formatPct } from '@/features/progress/format';
import { Text, intensityColor, space, useTheme } from '@/ui';

import type { SeriesKey } from './streamModel';
import { zoneRows } from './zoneModel';

const ROW_MAX_SCALE = 1.15;

/** Time in Z1 … Z5: a bar per zone with its limits, its time and its share. */
export function ZoneRows({ zones, series, sport }: { zones: ZoneTime; series: SeriesKey; sport: Sport }) {
  const { colors } = useTheme();
  // With larger text the bar goes to a line of its own.
  const large = useWindowDimensions().fontScale > ROW_MAX_SCALE;
  const rows = zoneRows(zones, series, sport);
  const max = Math.max(...rows.map((r) => r.share), 0.01);
  return (
    <View style={styles.rows}>
      {rows.map((r) => (
        <View
          key={r.name}
          style={[styles.row, large && styles.wrap]}
          accessible
          accessibilityLabel={`${r.name}${r.limits ? `, ${r.limits}` : ''}: ${r.time}, ${formatPct(r.share)}`}>
          <Text variant="caption" style={large ? null : styles.name}>
            {r.name}
          </Text>
          {r.limits ? (
            <Text variant="caption" color="textMuted" style={[styles.number, large ? styles.free : styles.limits]}>
              {r.limits}
            </Text>
          ) : null}
          {large && !r.limits ? <View style={styles.free} /> : null}
          <View style={[styles.track, large ? styles.below : styles.beside, { backgroundColor: colors.surfaceAlt }]}>
            {r.share > 0 ? <View style={[styles.bar, { backgroundColor: intensityColor[r.intensity], width: `${Math.max(2, (r.share / max) * 100)}%` }]} /> : null}
          </View>
          <Text variant="caption" style={[styles.number, styles.right, large ? null : styles.time]}>
            {r.time}
          </Text>
          <Text variant="caption" color="textMuted" style={[styles.number, styles.right, large ? null : styles.share]}>
            {formatPct(r.share)}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  rows: { gap: space.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  wrap: { paddingBottom: 10 + space.xs },
  name: { width: 22 },
  limits: { width: 76 },
  time: { width: 52 },
  share: { width: 38 },
  free: { flex: 1 },
  track: { height: 10, borderRadius: 5, overflow: 'hidden' },
  beside: { flex: 1 },
  below: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  bar: { height: 10, borderRadius: 5 },
  number: { fontVariant: ['tabular-nums'] },
  right: { textAlign: 'right' },
});
