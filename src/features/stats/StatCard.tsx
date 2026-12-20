import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { Text, radius, space, useTheme } from '@/ui';
import { continuous } from '@/ui/theme';

export interface StatCardProps {
  title: string;
  /** A short data line at the right of the title («82 %», «3 días»). */
  aside?: string;
  /** One VoiceOver sentence that reads the whole card. */
  accessibilityLabel: string;
  children: ReactNode;
}

/** One rewind card: `surface`, title, then its picture. The picture is hidden from VoiceOver (the label reads it). */
export function StatCard({ title, aside, accessibilityLabel, children }: StatCardProps) {
  const { colors } = useTheme();
  return (
    <View accessible accessibilityLabel={accessibilityLabel} style={[styles.card, { backgroundColor: colors.surface }]}>
      <View style={styles.head}>
        <Text variant="heading" style={styles.title}>
          {title}
        </Text>
        {aside ? (
          <Text variant="callout" color="textMuted">
            {aside}
          </Text>
        ) : null}
      </View>
      <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={styles.body}>
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: radius.lg,
    ...continuous,
    padding: space.lg,
    gap: space.md,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: space.md,
  },
  title: { flexShrink: 1 },
  body: { gap: space.md },
});
