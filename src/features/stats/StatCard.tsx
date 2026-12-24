import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import type { TermId } from '@/domain/glossary';
import { InfoCorner, Text, iconSize, radius, space, useTheme } from '@/ui';
import { continuous } from '@/ui/theme';

export interface StatCardProps {
  title: string;
  /** Technical word of the card: its «i» goes in the corner. */
  info?: TermId;
  /** A short data line at the right of the title («82 %», «3 días»). */
  aside?: string;
  /** One VoiceOver sentence that reads the whole card; without it, its figures are read one by one. */
  accessibilityLabel?: string;
  children: ReactNode;
}

/** One rewind card: `surface`, title, then its picture. The picture is hidden from VoiceOver when the label reads it. */
export function StatCard({ title, info, aside, accessibilityLabel, children }: StatCardProps) {
  const { colors } = useTheme();
  const whole = accessibilityLabel !== undefined;
  return (
    <InfoCorner term={info} top={space.lg + 3} right={space.lg}>
      <View accessible={whole} accessibilityLabel={accessibilityLabel} style={[styles.card, { backgroundColor: colors.surface }]}>
        <View style={[styles.head, info && styles.headInfo]}>
          <Text variant="heading" accessibilityRole="header" style={styles.title}>
            {title}
          </Text>
          {aside ? (
            <Text variant="callout" color="textMuted">
              {aside}
            </Text>
          ) : null}
        </View>
        <View importantForAccessibility={whole ? 'no-hide-descendants' : 'auto'} accessibilityElementsHidden={whole} style={styles.body}>
          {children}
        </View>
      </View>
    </InfoCorner>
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
  headInfo: { paddingRight: iconSize.sm + space.sm },
  title: { flexShrink: 1 },
  body: { gap: space.md },
});
