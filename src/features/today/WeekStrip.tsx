import { Pressable, StyleSheet, View } from 'react-native';

import type { ISODate, Workout } from '@/domain/types';
import { Text, haptics, radius, space, useTheme } from '@/ui';

import { stripDayLabel, stripDays, type StripDay } from './stripModel';

const DOT = 6;

export interface WeekStripProps {
  workouts: readonly Workout[];
  weekStart: ISODate;
  today: ISODate;
  selected: ISODate;
  onSelect: (date: ISODate) => void;
}

/**
 * Seven days, Monday to Sunday: letter, number and up to three sport dots (filled = done). The day
 * on screen is an ink pill; today keeps a grey one while another day is chosen.
 */
export function WeekStrip({ workouts, weekStart, today, selected, onSelect }: WeekStripProps) {
  const days = stripDays(workouts, weekStart, today);
  return (
    <View style={styles.row} accessibilityRole="tablist">
      {days.map((day) => (
        <DayCell key={day.date} day={day} selected={day.date === selected} onPress={() => onSelect(day.date)} />
      ))}
    </View>
  );
}

function DayCell({ day, selected, onPress }: { day: StripDay; selected: boolean; onPress: () => void }) {
  const theme = useTheme();
  const { colors } = theme;
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityLabel={stripDayLabel(day)}
      accessibilityState={{ selected }}
      onPress={() => {
        haptics.tap();
        onPress();
      }}
      style={({ pressed }) => [
        styles.cell,
        { backgroundColor: selected ? colors.selected : day.isToday ? colors.surfaceAlt : 'transparent' },
        pressed && styles.pressed,
      ]}>
      <Text variant="caption" style={{ color: selected ? colors.onSelected : colors.textMuted }}>
        {day.letter}
      </Text>
      <Text variant="metricSmall" style={[styles.number, { color: selected ? colors.onSelected : colors.text }]}>
        {day.number}
      </Text>
      <View style={styles.dots}>
        {day.dots.map((dot, index) => {
          const tones = theme.sport(dot.sport);
          // On the ink pill the pastel reads; on paper the strong tone. At night it is the other way round.
          const color = selected ? (theme.isDark ? tones.deep : tones.fill) : tones.base;
          return <View key={index} style={[styles.dot, dot.done ? { backgroundColor: color } : { borderWidth: 1.5, borderColor: color }]} />;
        })}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between' },
  cell: { flex: 1, alignItems: 'center', minHeight: 64, paddingVertical: space.sm, borderRadius: radius.lg, borderCurve: 'continuous' },
  pressed: { opacity: 0.6 },
  number: { fontSize: 21, lineHeight: 25 },
  dots: { flexDirection: 'row', gap: 3, height: DOT, alignItems: 'center', marginTop: 2 },
  dot: { width: DOT, height: DOT, borderRadius: DOT / 2 },
});
