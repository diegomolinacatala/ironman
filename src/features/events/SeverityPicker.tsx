import { Pressable, StyleSheet, View } from 'react-native';

import { severityLabel } from '@/domain/labels';
import type { LifeEventKind, Severity } from '@/domain/types';
import { Icon, List, Text, haptics, space, useTheme } from '@/ui';

import { SEVERITIES } from './kinds';

export interface SeverityPickerProps {
  kind: LifeEventKind;
  value: Severity;
  onChange: (s: Severity) => void;
  label: string;
}

/** Three rows in one list with a check at the chosen one. */
export function SeverityPicker({ kind, value, onChange, label }: SeverityPickerProps) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label}>
      <List>
        {SEVERITIES.map((s) => (
          <SeverityRow key={s} text={severityLabel(kind, s)} selected={s === value} onPress={() => onChange(s)} />
        ))}
      </List>
    </View>
  );
}

function SeverityRow({ text, selected, onPress }: { text: string; selected: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={text}
      onPress={() => {
        haptics.tap();
        onPress();
      }}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surfacePressed }]}>
      <Text variant={selected ? 'bodyStrong' : 'body'} style={styles.text}>
        {text}
      </Text>
      <View style={styles.check}>{selected ? <Icon name="check" size={18} color={colors.text} weight="bold" /> : null}</View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 52, paddingHorizontal: space.lg },
  text: { flex: 1 },
  check: { width: 18 },
});
