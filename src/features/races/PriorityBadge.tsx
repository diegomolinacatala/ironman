import { StyleSheet, View } from 'react-native';

import type { RacePriority } from '@/domain/types';
import { Text, fonts, useTheme } from '@/ui';

import { PRIORITY_INFO } from './raceModel';

/** A/B/C letter: A on the race yellow, B soft, C bare. */
export function PriorityBadge({ priority, size = 28 }: { priority: RacePriority; size?: number }) {
  const { colors } = useTheme();
  const palette =
    priority === 'A'
      ? { bg: colors.accent, fg: colors.onAccent }
      : priority === 'B'
        ? { bg: colors.surfaceAlt, fg: colors.text }
        : { bg: 'transparent', fg: colors.textMuted };
  return (
    <View
      accessible
      accessibilityLabel={`Prioridad ${priority}: ${PRIORITY_INFO[priority].title}`}
      style={[styles.badge, { width: size, height: size, borderRadius: Math.round(size * 0.3), backgroundColor: palette.bg }]}>
      <Text maxFontSizeMultiplier={1} style={[styles.letter, { color: palette.fg, fontSize: size * 0.5, lineHeight: size * 0.62 }]}>
        {priority}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { alignItems: 'center', justifyContent: 'center' },
  letter: { fontFamily: fonts.bodyBold },
});
