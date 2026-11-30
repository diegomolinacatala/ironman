import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import type { ISODate, Workout } from '@/domain/types';
import { partnerNameFor } from '@/features/workouts/draft';
import { space } from '@/ui';

import { layoutDay, sportTotals, type WeekKeys } from './calendarModel';
import type { WeekData } from './useWeekData';
import { WeekCalendar, type CalendarDayInput } from './WeekCalendar';
import { CalendarLegend } from './WeekHighlights';
import { busyIntervalsOn, eventsOn, workoutsOnDay } from './weekModel';

function minutesNow(): number {
  const now = new Date();
  return now.getHours() * 60 + now.getMinutes();
}

export interface WeekCalendarSectionProps {
  days: ISODate[];
  data: WeekData;
  keys: WeekKeys;
  onLongPressWorkout: (w: Workout) => void;
}

/** Plan → Semana in calendar mode: the colour key and the hour grid of the week. */
export function WeekCalendarSection({ days, data, keys, onLongPressWorkout }: WeekCalendarSectionProps) {
  const windows = data.profile?.availability.windows;
  const calendarDays = useMemo<CalendarDayInput[]>(
    () =>
      days.map((date) => {
        const busy = busyIntervalsOn(data.busyBlocks, date);
        return {
          ...layoutDay(date, workoutsOnDay(data.workouts, date), windows ?? [], busy),
          events: eventsOn(data.lifeEvents, date),
          busy,
        };
      }),
    [days, data.workouts, data.busyBlocks, data.lifeEvents, windows],
  );
  const keyIds = useMemo(() => new Set(keys.keys.map((w) => w.id)), [keys]);
  const totals = sportTotals(data.workouts);

  return (
    <View style={styles.root}>
      {totals.length > 0 ? (
        <CalendarLegend
          totals={totals}
          hasKey={keyIds.size > 0}
          hasEstimated={calendarDays.some((d) => d.blocks.some((b) => b.estimated))}
          hasBusy={calendarDays.some((d) => d.busy.length > 0)}
        />
      ) : null}
      <WeekCalendar
        days={calendarDays}
        today={data.today}
        keyIds={keyIds}
        nowMinutes={minutesNow()}
        partnerName={(w) => partnerNameFor(w, data.jointSessions, data.myId)}
        onLongPressWorkout={onLongPressWorkout}
      />
    </View>
  );
}

const styles = StyleSheet.create({ root: { gap: space.sm } });
