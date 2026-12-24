import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import type { SeasonWeek } from '@/domain/season';
import { Icon, Text, haptics, radius, space, useTheme } from '@/ui';

import { barHeight, phaseStartLabels } from './chartModel';
import { spokenHours, volumeSpoken, weekDates } from './seasonModel';

const CHART_HEIGHT = 168;
const COLUMN_MIN = 22;

export interface SeasonChartProps {
  weeks: readonly SeasonWeek[];
  selected: number;
  onSelect: (index: number) => void;
}

/** Weekly hours as bars coloured by phase, today marked under its bar, tap a bar to select the week. */
export function SeasonChart({ weeks, selected, onSelect }: SeasonChartProps) {
  const theme = useTheme();
  const { colors } = theme;
  const max = Math.max(1, ...weeks.map((w) => w.targetMinutes));
  const starts = phaseStartLabels(weeks);
  return (
    <View style={styles.root}>
      <View accessible accessibilityRole="image" accessibilityLabel={volumeSpoken(weeks)} style={styles.chartA11y}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.track}>
          {weeks.map((week, index) => {
            const isSelected = index === selected;
            const tone = isSelected ? colors.text : colors.borderStrong;
            const start = starts[index];
            return (
              <Pressable
                key={week.weekStart}
                accessibilityRole="button"
                accessibilityLabel={`${weekDates(week.weekStart)}, ${week.label}, ${spokenHours(week.targetMinutes)}`}
                accessibilityState={{ selected: isSelected }}
                testID={week.isCurrent ? 'season-current-bar' : undefined}
                onPress={() => {
                  haptics.tap();
                  onSelect(index);
                }}
                style={styles.column}>
                <View style={[styles.slot, isSelected && { backgroundColor: colors.surfaceAlt }]}>
                  <View
                    style={[
                      styles.bar,
                      { height: barHeight(week.targetMinutes, max, CHART_HEIGHT - space.md), backgroundColor: tone },
                      week.kind === 'rest' && { backgroundColor: 'transparent', borderWidth: 1.5, borderColor: tone },
                    ]}
                  />
                </View>
                <View style={styles.marker}>
                  {week.isCurrent ? (
                    <View style={[styles.today, { backgroundColor: colors.selected }]} />
                  ) : week.race ? (
                    <Icon name="flag" size={12} color={colors.text} />
                  ) : null}
                </View>
                <View style={styles.phase}>
                  {start ? (
                    <View style={styles.phaseText}>
                      <Text variant="caption" color="textMuted" numberOfLines={1}>
                        {start}
                      </Text>
                    </View>
                  ) : null}
                </View>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: space.md },
  chartA11y: { height: CHART_HEIGHT + 40 },
  track: { flexGrow: 1, gap: 2, paddingRight: 72 },
  column: { flex: 1, minWidth: COLUMN_MIN, alignItems: 'stretch' },
  slot: { height: CHART_HEIGHT, justifyContent: 'flex-end', alignItems: 'center', borderRadius: radius.sm },
  bar: { width: 14, borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  marker: { height: 20, alignItems: 'center', justifyContent: 'center' },
  today: { width: 6, height: 6, borderRadius: 3 },
  phase: { height: 18 },
  phaseText: { position: 'absolute', left: 0, top: 2, width: 96 },
});
