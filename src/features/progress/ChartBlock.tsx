import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import type { TermId } from '@/domain/glossary';
import { Icon, InfoCorner, Metric, Text, haptics, iconSize, radius, space, useTheme } from '@/ui';
import { continuous } from '@/ui/theme';

const CHEVRON = 14;

export interface ChartBlockProps {
  title: string;
  /** Technical word of the title: its «i» goes beside the chevron. */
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
    <InfoCorner term={info} top={space.lg - 1} right={space.lg + CHEVRON + space.md}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        onPress={() => {
          haptics.tap();
          onPress();
        }}
        style={({ pressed }) => [styles.block, { backgroundColor: pressed ? colors.surfacePressed : colors.surface }]}>
        <View style={styles.head}>
          <View style={[styles.headText, info && styles.headInfo]}>
            <Text variant="heading">{title}</Text>
            {value != null ? <Metric value={value} unit={unit} label={caption} /> : null}
          </View>
          <Icon name="chevronRight" size={CHEVRON} color={colors.textFaint} />
        </View>
        <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          {children}
        </View>
      </Pressable>
    </InfoCorner>
  );
}

const styles = StyleSheet.create({
  block: { borderRadius: radius.lg, ...continuous, padding: space.lg, gap: space.md },
  head: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: space.md },
  headText: { flex: 1, gap: space.xxs },
  headInfo: { paddingRight: iconSize.sm + space.sm },
});
