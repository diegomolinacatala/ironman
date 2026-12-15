import { Pressable, StyleSheet, View } from 'react-native';

import type { ISODate, Workout } from '@/domain/types';
import { Text, haptics, radius, space, useTheme } from '@/ui';

import { stripDayLabel, stripDays, type StripDay } from './stripModel';

const DAY_NUMBER = 32;
const DOT = 6;

export interface WeekStripProps {
  workouts: readonly Workout[];
  weekStart: ISODate;
  today: ISODate;
  selected: ISODate;
  onSelect: (date: ISODate) => void;
}

/** Seven days, Monday to Sunday: letter, number and up to three sport dots (filled = done). */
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
      style={({ pressed }) => [styles.cell, pressed && styles.pressed]}>
      <Text variant="caption" color={day.isToday ? 'text' : 'textFaint'}>
        {day.letter}
      </Text>
      <View
        style={[
          styles.number,
          selected ? { backgroundColor: colors.accent } : day.isToday ? { borderWidth: 1.5, borderColor: colors.accent } : null,
        ]}>
        <Text variant="bodyStrong" style={{ color: selected ? colors.onAccent : colors.text }}>
          {day.number}
        </Text>
      </View>
      <View style={styles.dots}>
        {day.dots.map((dot, index) => {
          const color = theme.sport(dot.sport).base;
          return (
            <View
              key={index}
              style={[styles.dot, dot.done ? { backgroundColor: color } : { borderWidth: 1.5, borderColor: color }]}
            />
          );
        })}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between' },
  cell: { flex: 1, alignItems: 'center', gap: space.xs, minHeight: 44 },
  pressed: { opacity: 0.6 },
  number: { width: DAY_NUMBER, height: DAY_NUMBER, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  dots: { flexDirection: 'row', gap: 3, height: DOT, alignItems: 'center' },
  dot: { width: DOT, height: DOT, borderRadius: DOT / 2 },
});
