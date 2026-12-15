import { StyleSheet, View } from 'react-native';

import { Text, space } from '@/ui';

import { LineChart } from './LineChart';
import { recoveryFigure } from './progressFigures';
import { usualRange, recoverySummary, type RecoverySeries } from './recoveryModel';

/** VFC, pulso and sueño of the last 28 days: label and last value at the left, the line at the right. */
export function RecoveryLines({ series }: { series: readonly RecoverySeries[] }) {
  return (
    <View style={styles.rows}>
      {series.map((s) => (
        <View key={s.key} style={styles.row} accessible accessibilityLabel={recoverySummary(s)}>
          <View style={styles.label}>
            <Text variant="caption" color="textMuted">
              {s.label}
            </Text>
            <Text variant="metricSmall">{recoveryFigure(s) ?? '—'}</Text>
          </View>
          <View style={styles.chart}>
            <LineChart values={s.values} band={usualRange(s.values)} />
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  rows: { gap: space.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.lg },
  label: { width: 112 },
  chart: { flex: 1 },
});
