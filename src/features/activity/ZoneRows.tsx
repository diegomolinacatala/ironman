import { StyleSheet, View, useWindowDimensions } from 'react-native';

import type { Sport, ZoneTime } from '@/domain/types';
import { formatPct } from '@/features/progress/format';
import { Text, intensityColor, space, useTheme } from '@/ui';

import type { SeriesKey } from './streamModel';
import { zoneRows } from './zoneModel';

/** Time in Z1 … Z5: a bar per zone with its limits, its time and its share. */
export function ZoneRows({ zones, series, sport }: { zones: ZoneTime; series: SeriesKey; sport: Sport }) {
  const { colors } = useTheme();
  const scale = Math.min(1.4, useWindowDimensions().fontScale);
  const rows = zoneRows(zones, series, sport);
  const max = Math.max(...rows.map((r) => r.share), 0.01);
  return (
    <View style={styles.rows}>
      {rows.map((r) => (
        <View
          key={r.name}
          style={styles.row}
          accessible
          accessibilityLabel={`${r.name}${r.limits ? `, ${r.limits}` : ''}: ${r.time}, ${formatPct(r.share)}`}>
          <Text variant="caption" style={{ width: 22 * scale }}>
            {r.name}
          </Text>
          {r.limits ? (
            <Text variant="caption" color="textMuted" style={[styles.number, { width: 76 * scale }]}>
              {r.limits}
            </Text>
          ) : null}
          <View style={[styles.track, { backgroundColor: colors.surfaceAlt }]}>
            {r.share > 0 ? <View style={[styles.bar, { backgroundColor: intensityColor[r.intensity], width: `${Math.max(2, (r.share / max) * 100)}%` }]} /> : null}
          </View>
          <Text variant="caption" style={[styles.number, styles.right, { width: 52 * scale }]}>
            {r.time}
          </Text>
          <Text variant="caption" color="textMuted" style={[styles.number, styles.right, { width: 38 * scale }]}>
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
  track: { flex: 1, height: 10, borderRadius: 5, overflow: 'hidden' },
  bar: { height: 10, borderRadius: 5 },
  number: { fontVariant: ['tabular-nums'] },
  right: { textAlign: 'right' },
});
