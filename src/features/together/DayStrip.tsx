import { Pressable, StyleSheet, View } from 'react-native';

import { weekdayOf } from '@/domain/dates';
import { weekdayInitial, weekdayLabel } from '@/domain/labels';
import type { ISODate } from '@/domain/types';
import { Text, fonts, haptics, radius, space, useTheme } from '@/ui';

import { dayStripLabel } from './dualDayModel';
import type { CompareDay, LaneEntry } from './types';

const MAX_DOTS = 3;

export interface DayStripProps {
  days: readonly CompareDay[];
  selected: ISODate | null;
  friendName: string;
  onSelect: (date: ISODate) => void;
}

/**
 * The week as seven days, each with two rows of sport dots (you on top, your friend below) and a
 * "juntos" mark when you share free time: pick the day to compare in detail.
 */
export function DayStrip({ days, selected, friendName, onSelect }: DayStripProps) {
  return (
    // Seven pills share the width: the whole week always fits, no sideways scrolling.
    <View style={styles.row} accessibilityRole="tablist">
      {days.map((day) => (
        <DayPill key={day.date} day={day} selected={day.date === selected} friendName={friendName} onPress={() => onSelect(day.date)} />
      ))}
    </View>
  );
}

function Dots({ entries }: { entries: readonly LaneEntry[] }) {
  const { colors, sport } = useTheme();
  const workouts = entries.filter((e) => e.kind === 'workout' && e.sport);
  const busy = entries.some((e) => e.kind !== 'workout');
  return (
    <View style={styles.dots}>
      {workouts.slice(0, MAX_DOTS).map((e) => (
        <View key={e.key} style={[styles.dot, { backgroundColor: e.sport ? sport(e.sport).base : colors.textMuted }]} />
      ))}
      {workouts.length === 0 && busy ? <View style={[styles.dot, { backgroundColor: colors.borderStrong }]} /> : null}
      {workouts.length === 0 && !busy ? <View style={[styles.dot, styles.empty, { borderColor: colors.borderStrong }]} /> : null}
    </View>
  );
}

function DayPill({ day, selected, friendName, onPress }: { day: CompareDay; selected: boolean; friendName: string; onPress: () => void }) {
  const { colors } = useTheme();
  const weekday = weekdayOf(day.date);
  const dayNumber = Number.parseInt(day.date.slice(8), 10);
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected }}
      accessibilityLabel={`${weekdayLabel(weekday)} ${dayNumber}${day.isToday ? ', hoy' : ''}: ${dayStripLabel(day, friendName)}`}
      onPress={() => {
        haptics.tap();
        onPress();
      }}
      style={({ pressed }) => [
        styles.pill,
        {
          backgroundColor: selected ? colors.accent : pressed ? colors.surfacePressed : colors.surface,
          borderColor: selected ? colors.accent : day.isToday ? colors.accentInk : colors.border,
          opacity: day.isPast && !selected ? 0.55 : 1,
        },
      ]}>
      <Text variant="caption" style={{ color: selected ? colors.onAccent : colors.textMuted }}>
        {weekdayInitial(weekday)}
      </Text>
      <Text variant="metricSmall" style={{ color: selected ? colors.onAccent : colors.text, fontFamily: fonts.numeric }}>
        {String(dayNumber)}
      </Text>
      <View style={styles.lanes}>
        <Dots entries={day.mine} />
        <Dots entries={day.theirs} />
      </View>
      {day.slots.length > 0 ? (
        <View style={[styles.together, { backgroundColor: selected ? colors.onAccent : colors.accentInk }]} />
      ) : (
        <View style={styles.togetherSpacer} />
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: space.xs, paddingVertical: space.xxs },
  pill: {
    flex: 1,
    minWidth: 0,
    borderRadius: radius.md,
    borderWidth: 1,
    alignItems: 'center',
    paddingTop: space.sm,
    paddingBottom: space.xs,
    gap: space.xxs,
  },
  lanes: { gap: 3, paddingVertical: 3, marginTop: space.xxs },
  dots: { flexDirection: 'row', gap: 2, justifyContent: 'center', minHeight: 6 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  empty: { borderWidth: 1, backgroundColor: 'transparent' },
  together: { width: 14, height: 3, borderRadius: 2, marginTop: 2 },
  togetherSpacer: { height: 5 },
});
