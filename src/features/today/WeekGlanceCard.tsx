import { router } from 'expo-router';
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { startOfWeek, weekRange } from '@/domain/dates';
import { weekdayInitial, weekdayLabel } from '@/domain/labels';
import type { ISODate } from '@/domain/types';
import { useWorkouts } from '@/data/queries';
import { Card, Icon, ProgressBar, Text, fonts, haptics, radius, space, useTheme } from '@/ui';

import { glanceSummary, weekGlance, type GlanceDay } from './weekGlance';

const BAR_HEIGHT = 44;
const MIN_BLOCK = 4;

/**
 * "Tu semana" on Hoy: done vs planned at a glance (one column per day, each session a sport-
 * coloured segment: solid when done, soft when still to do) and one line of totals. Opens Plan.
 */
export function WeekGlanceCard({ today }: { today: ISODate }) {
  const { colors } = useTheme();
  const weekStart = startOfWeek(today);
  const workouts = useWorkouts(weekRange(weekStart));
  const glance = useMemo(() => weekGlance(workouts.data ?? [], weekStart, today), [workouts.data, weekStart, today]);
  if (workouts.isLoading || !workouts.data) return null;
  const summary = glanceSummary(glance);
  const progress = glance.plannedMinutes > 0 ? glance.doneMinutes / glance.plannedMinutes : 0;

  return (
    <Card
      padding="lg"
      onPress={() => {
        haptics.tap();
        router.navigate('/week');
      }}
      accessibilityLabel={`Tu semana: ${summary}. Abre el plan`}
      style={styles.card}>
      <View style={styles.head}>
        <View style={styles.flex}>
          <Text variant="heading">Tu semana</Text>
          <Text variant="caption" color="textMuted">
            {summary}
          </Text>
        </View>
        <Icon name="chevronRight" size={16} color={colors.textMuted} />
      </View>
      <View style={styles.days} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {glance.days.map((day) => (
          <DayColumn key={day.date} day={day} max={glance.maxMinutes} />
        ))}
      </View>
      <ProgressBar value={progress} height={6} accessibilityLabel={`Hecho ${Math.round(progress * 100)} % del tiempo de la semana`} />
    </Card>
  );
}

function DayColumn({ day, max }: { day: GlanceDay; max: number }) {
  const { colors, sport } = useTheme();
  const scale = max > 0 ? BAR_HEIGHT / max : 0;
  return (
    <View style={styles.day} accessibilityLabel={weekdayLabel(day.weekday)}>
      <View style={[styles.track, { backgroundColor: day.isToday ? colors.accentSoft : colors.surfaceAlt }]}>
        {day.blocks.length === 0 ? null : (
          <View style={styles.stack}>
            {day.blocks.map((block, i) => {
              const tone = sport(block.sport);
              return (
                <View
                  key={`${block.sport}-${i}`}
                  style={{
                    height: Math.max(MIN_BLOCK, block.minutes * scale),
                    borderRadius: 3,
                    backgroundColor: block.done ? tone.base : tone.tint,
                    borderWidth: block.done ? 0 : 1,
                    borderColor: tone.base,
                    opacity: block.skipped ? 0.35 : 1,
                  }}
                />
              );
            })}
          </View>
        )}
      </View>
      <Text variant="caption" color={day.isToday ? 'accentInk' : 'textMuted'} style={day.isToday ? styles.today : undefined}>
        {weekdayInitial(day.weekday)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: space.md },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  flex: { flex: 1, gap: space.xxs },
  days: { flexDirection: 'row', gap: space.xs },
  day: { flex: 1, alignItems: 'center', gap: space.xs },
  track: { width: '100%', height: BAR_HEIGHT + space.sm, borderRadius: radius.sm, justifyContent: 'flex-end', padding: space.xxs + 1, overflow: 'hidden' },
  stack: { gap: 2, justifyContent: 'flex-end' },
  today: { fontFamily: fonts.bodyBold },
});
