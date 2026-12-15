import { useMemo } from 'react';

import type { ISODate, Workout } from '@/domain/types';
import { partnerNameFor } from '@/features/workouts/draft';

import { layoutDay, weekKeys } from './calendarModel';
import { looseJointOn } from './WeekAgenda';
import type { WeekData } from './useWeekData';
import { WeekCalendar, type CalendarDayInput } from './WeekCalendar';
import { busyIntervalsOn, eventsOn, workoutsOnDay } from './weekModel';

function minutesNow(): number {
  const now = new Date();
  return now.getHours() * 60 + now.getMinutes();
}

export interface WeekCalendarSectionProps {
  days: ISODate[];
  data: WeekData;
  onLongPressWorkout: (w: Workout) => void;
}

/** Plan → Semana, second view: the hour grid of the week. */
export function WeekCalendarSection({ days, data, onLongPressWorkout }: WeekCalendarSectionProps) {
  const windows = data.profile?.availability.windows;
  const calendarDays = useMemo<CalendarDayInput[]>(
    () =>
      days.map((date) => {
        const busy = busyIntervalsOn(data.busyBlocks, date);
        return {
          ...layoutDay(date, workoutsOnDay(data.workouts, date), windows ?? [], busy),
          events: eventsOn(data.lifeEvents, date),
          joint: looseJointOn(data.jointSessions, data.workouts, date, data.myId ?? null),
          busy,
        };
      }),
    [days, data.workouts, data.busyBlocks, data.lifeEvents, data.jointSessions, data.myId, windows],
  );
  const keyIds = useMemo(() => new Set(weekKeys(data.workouts).keys.map((w) => w.id)), [data.workouts]);
  return (
    <WeekCalendar
      days={calendarDays}
      today={data.today}
      keyIds={keyIds}
      nowMinutes={minutesNow()}
      partnerName={(w) => partnerNameFor(w, data.jointSessions, data.myId)}
      onLongPressWorkout={onLongPressWorkout}
    />
  );
}
