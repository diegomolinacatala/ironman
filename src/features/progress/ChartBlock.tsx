import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import type { TermId } from '@/domain/glossary';
import { Icon, InfoCard, Metric, Text, haptics, radius, space, useTheme } from '@/ui';
import { continuous } from '@/ui/theme';

export interface ChartBlockProps {
  title: string;
  /** Technical word of the title: adds its «i». */
  info?: TermId;
  value?: string;
  unit?: string;
  /** Small line under the number: a word or a figure, never a sentence about the chart. */
  caption?: string;
  /** One VoiceOver sentence for the whole block. */
  accessibilityLabel: string;
  onPress: () => void;
  children: ReactNode;
}

/** A full-width chart on `surface`: heading, one big number, the chart. The whole block opens the detail. */
export function ChartBlock({ title, info, value, unit, caption, accessibilityLabel, onPress, children }: ChartBlockProps) {
  const { colors } = useTheme();
  return (
    <InfoCard term={info} title={title}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        onPress={() => {
          haptics.tap();
          onPress();
        }}
        style={({ pressed }) => [styles.block, { backgroundColor: pressed ? colors.surfacePressed : colors.surface }]}>
        <View style={styles.head}>
          <View style={styles.headText}>
            <Text variant="heading">{title}</Text>
            {value != null ? <Metric value={value} unit={unit} label={caption} /> : null}
          </View>
          <Icon name="chevronRight" size={14} color={colors.textFaint} />
        </View>
        <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          {children}
        </View>
      </Pressable>
    </InfoCard>
  );
}

const styles = StyleSheet.create({
  block: { borderRadius: radius.lg, ...continuous, padding: space.lg, gap: space.md },
  head: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: space.md },
  headText: { flex: 1, gap: space.xxs },
});
