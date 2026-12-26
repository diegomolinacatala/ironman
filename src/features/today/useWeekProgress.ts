import { useMemo } from 'react';

import { useAuth } from '@/data/context';
import { useLifeEvents, useSharedStreaks, useWeekStandings, useWorkouts } from '@/data/queries';
import { addDays, startOfWeek } from '@/domain/dates';
import type { ISODate, Workout } from '@/domain/types';
import { useReadiness } from '@/features/checkin/useReadiness';
import { LEAGUE_WEEKS, leagueWeek } from '@/features/social/leagueModel';

import { isOff, weekProgress, weekPush, type WeekProgress } from './weekProgress';

/**
 * My week against my plan, with or without friends. Null while anything it depends on is loading: the line never shows
 * a figure and then takes it back. `saved` = a session just marked as done, in case the list has not caught up yet.
 */
export function useWeekProgress(today: ISODate, saved: Workout | null = null): WeekProgress | null {
  const myId = useAuth().session?.userId;
  const weekStart = startOfWeek(today);
  const week = { from: weekStart, to: addDays(weekStart, 6) };
  const workouts = useWorkouts(week).data;
  const events = useLifeEvents(week).data;
  // The same weeks as Monday's ranking: Hoy already loads them.
  const standings = useWeekStandings(leagueWeek(today), LEAGUE_WEEKS);
  const { readiness, isLoading } = useReadiness(today);
  const past = standings.data;
  const waiting = isLoading || standings.isLoading;
  const takeItEasy = readiness?.level === 'red' || readiness?.illness?.kind === 'possible_illness';
  return useMemo(() => {
    if (!workouts || !events || waiting) return null;
    return weekProgress({
      today,
      workouts: saved ? workouts.map((w) => (w.id === saved.id ? saved : w)) : workouts,
      events,
      past: (past ?? []).filter((w) => w.profile.id === myId),
      takeItEasy,
    });
  }, [today, workouts, saved, events, past, myId, takeItEasy, waiting]);
}

/** What the reminder of the next session adds (`weekPush`), or null. */
export function useWeekPush(today: ISODate): { date: ISODate; text: string } | null {
  const progress = useWeekProgress(today);
  const streaks = useSharedStreaks().data;
  return useMemo(() => (progress ? weekPush(progress, streaks ?? []) : null), [progress, streaks]);
}

/** Whether the phone may leave the notice for a week away: not while injured or ill (nor before knowing it). */
export function useComebackNotice(today: ISODate): boolean {
  const events = useLifeEvents({ from: today, to: today }).data;
  return events != null && !isOff(events, today);
}
