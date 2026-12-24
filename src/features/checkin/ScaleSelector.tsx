import { Pressable, StyleSheet, View } from 'react-native';

import type { Score5 } from '@/domain/types';
import { Text, haptics, radius, space, useTheme } from '@/ui';

export interface ScaleSelectorProps {
  label: string;
  /** Five short words, from 1 to 5 of the stored score: each end says what it means without a tap. */
  words: readonly [string, string, string, string, string];
  value: Score5 | null;
  onChange: (value: Score5) => void;
  /** Shows 5 first: both morning scales read from worst to best whatever the stored score means. */
  reversed?: boolean;
}

const SCORES: readonly Score5[] = [1, 2, 3, 4, 5];
const TARGET = 44;

/** Five real buttons in a row (`surfaceAlt`, the chosen one in ink), the chosen word at the right of the label. */
export function ScaleSelector({ label, words, value, onChange, reversed = false }: ScaleSelectorProps) {
  const { colors } = useTheme();
  return (
    <View style={styles.root}>
      <View style={styles.head}>
        <Text variant="bodyStrong">{label}</Text>
        <Text variant="body" color="textMuted" accessibilityLiveRegion="polite">
          {value ? words[value - 1] : ''}
        </Text>
      </View>
      <View style={styles.segments} accessibilityRole="radiogroup" accessibilityLabel={label}>
        {(reversed ? [...SCORES].reverse() : SCORES).map((score) => {
          const selected = value === score;
          return (
            <Pressable
              key={score}
              accessibilityRole="radio"
              accessibilityLabel={words[score - 1]}
              accessibilityState={{ selected, checked: selected }}
              onPress={() => {
                haptics.tap();
                onChange(score);
              }}
              style={({ pressed }) => [styles.button, { backgroundColor: selected ? colors.selected : colors.surfaceAlt }, pressed && styles.pressed]}>
              {/* «Cargadas» fills the button: with large text it shrinks to fit instead of losing letters. */}
              <Text variant="caption" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={{ color: selected ? colors.onSelected : colors.text }}>
                {words[score - 1]}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: space.sm },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: space.md },
  segments: { flexDirection: 'row', gap: space.xs },
  button: { flex: 1, height: TARGET, borderRadius: radius.md, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 2 },
  pressed: { opacity: 0.7 },
});
