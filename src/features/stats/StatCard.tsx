import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import type { TermId } from '@/domain/glossary';
import { InfoCard, Text, radius, space, useTheme } from '@/ui';
import { continuous } from '@/ui/theme';

export interface StatCardProps {
  title: string;
  /** Technical word of the card: adds its «i». */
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
    <InfoCard term={info} title={title}>
      <View accessible={whole} accessibilityLabel={accessibilityLabel} style={[styles.card, { backgroundColor: colors.surface }]}>
        <View style={styles.head}>
          <Text variant="heading" accessibilityRole="header" style={[styles.title, info && styles.titleInfo]}>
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
    </InfoCard>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: radius.lg,
    ...continuous,
    padding: space.lg,
    gap: space.md,
  },
  // The line at the right goes under the title when both do not fit.
  head: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    columnGap: space.md,
  },
  title: { flexShrink: 1 },
  // Room for the «i», which `InfoCard` draws on top.
  titleInfo: { marginRight: space.xl },
  body: { gap: space.md },
});
