import { StyleSheet, View } from 'react-native';

import { formatHours } from '@/features/progress/format';
import { Text, space } from '@/ui';

import type { PreviewResult } from './proposalDiff';

function Figure({ label, value, muted }: { label: string; value: string; muted?: boolean }) {
  return (
    <View style={styles.figure}>
      <Text variant="caption" color="textMuted">
        {label}
      </Text>
      <Text variant="metric" color={muted ? 'textMuted' : 'text'}>
        {value}
      </Text>
    </View>
  );
}

/** Weekly hours now and after applying the selected changes: two numbers. */
export function PreviewTotals({ preview }: { preview: PreviewResult }) {
  const before = formatHours(preview.before.minutes);
  const after = formatHours(preview.after.minutes);
  return (
    <View style={styles.root} accessible accessibilityLabel={`Horas de la semana: ahora ${before}, después ${after}`}>
      <Figure label="Ahora" value={before} muted />
      <Figure label="Después" value={after} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flexDirection: 'row', gap: space.xxxl },
  figure: { gap: 2 },
});
