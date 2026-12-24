import { StyleSheet, View } from 'react-native';

import type { ISODate, Workout } from '@/domain/types';
import { Card, Text, radius, space, useTheme } from '@/ui';

import { WEEKDAY_INITIALS } from './calendarModel';
import { barHeights, dayBars, dayBarsLabel } from './weekBar';

const PLOT_HEIGHT = 66;
const PAST_OPACITY = 0.55;

export interface WeekBarsProps {
  days: readonly ISODate[];
  workouts: readonly Workout[];
  today: ISODate;
}

/** The shape of the week: one column per day, one pastel block per sport, as tall as it is long. */
export function WeekBars({ days, workouts, today }: WeekBarsProps) {
  const { colors, sport } = useTheme();
  const bars = dayBars(workouts, days);
  const heights = barHeights(bars, PLOT_HEIGHT);
  return (
    <Card padding={0}>
      <View accessible accessibilityRole="image" accessibilityLabel={dayBarsLabel(bars)} testID="week-bars" style={styles.row}>
        {bars.map((day, index) => {
          const isToday = day.date === today;
          return (
            <View key={day.date} style={styles.day}>
              <View style={[styles.plot, day.date < today && styles.past]}>
                {day.segments.length === 0 ? <View style={[styles.empty, { backgroundColor: colors.surfacePressed }]} /> : null}
                {day.segments.map((segment, i) => (
                  <View key={segment.sport} style={[styles.block, { height: heights[index]?.[i] ?? 0, backgroundColor: sport(segment.sport).fill }]} />
                ))}
              </View>
              <View style={[styles.letter, isToday && { backgroundColor: colors.selected }]}>
                <Text variant="caption" style={{ color: isToday ? colors.onSelected : colors.textMuted }}>
                  {WEEKDAY_INITIALS[index] ?? ''}
                </Text>
              </View>
            </View>
          );
        })}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { paddingHorizontal: space.md, paddingTop: space.lg, paddingBottom: space.sm, flexDirection: 'row', justifyContent: 'space-between', gap: space.xs },
  day: { flex: 1, alignItems: 'center', gap: space.xs },
  plot: { alignSelf: 'stretch', maxWidth: 44, width: '100%', height: PLOT_HEIGHT, justifyContent: 'flex-end', gap: 2, marginHorizontal: 'auto' },
  past: { opacity: PAST_OPACITY },
  block: { borderRadius: 7 },
  empty: { height: 5, borderRadius: 3 },
  letter: { minWidth: 32, minHeight: 22, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
});
