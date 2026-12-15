import { addDays, startOfWeek, weekRange } from '@/domain/dates';
import { weekSummary, type WeekSummary } from '@/domain/load';
import type { PhaseInfo } from '@/domain/periodization';
import type { StressSleepSignal } from '@/domain/stressSleep';
import type { BusyBlock, ISODate, JointSession, LifeEvent, Profile, Race, UUID, WeekPlan, Workout } from '@/domain/types';
import { useAuth } from '@/data/context';
import { useBusyBlocks, useCheckins, useJointSessions, useLifeEvents, useProfile, useRaces, useWeekPlans, useWorkouts } from '@/data/queries';
import { useToday } from '@/lib/useToday';

import { LIFE_EVENT_LOOKBACK_DAYS } from '../events/lifeEventLookback';
import { useStressSleep } from '../stress/useStressSleep';
import { useFitnessMinutes } from './useFitnessMinutes';
import { recentWeeklyMinutes, weekPhaseOf } from './weekModel';

const RECENT_WEEKS = 4;

export interface WeekData {
  today: ISODate;
  myId: UUID | undefined;
  workouts: Workout[];
  lifeEvents: LifeEvent[];
  busyBlocks: BusyBlock[];
  jointSessions: JointSession[];
  races: Race[];
  profile: Profile | null;
  summary: WeekSummary;
  /** Periodization of the week with its override (Plan → General) applied; null until races load. */
  phase: PhaseInfo | null;
  /** The athlete's / coach's override for this week when it applies, else null. */
  weekPlan: WeekPlan | null;
  /** Weekly hours × the adjusted volume factor ("Objetivo"). */
  targetHours: number | null;
  recentMinutes: number[];
  /** Completed minutes of the 4 weeks before the current week: the athlete's volume for a short-notice plan. */
  fitnessMinutes: number[];
  /** Completed workouts of the 4 weeks before this one (planner ramp control). */
  history: Workout[];
  /** Stress (1–5) of today's check-in, null without one: ≥ 4 slows the planner's ramp. */
  checkinStress?: number | null;
  /** Stress costing sleep today (domain/stressSleep.ts): only for this week and the next. */
  stressSleep?: StressSleepSignal | null;
  isLoading: boolean;
  error: unknown;
  isRefreshing: boolean;
  refresh: () => Promise<void>;
}

/** Everything the Semana screen needs for one week. */
export function useWeekData(weekStart: ISODate): WeekData {
  const today = useToday();
  const range = weekRange(weekStart);
  const { session } = useAuth();
  const workouts = useWorkouts(range);
  const history = useWorkouts({ from: addDays(weekStart, -7 * RECENT_WEEKS), to: addDays(weekStart, -1) });
  // Events that ended up to LIFE_EVENT_LOOKBACK_DAYS before the week still restrict it (illness return, injuries, other sports).
  const lifeEvents = useLifeEvents({ from: addDays(weekStart, -LIFE_EVENT_LOOKBACK_DAYS), to: range.to });
  const busy = useBusyBlocks(range);
  const joint = useJointSessions(range);
  const races = useRaces();
  const profile = useProfile();
  const weekPlans = useWeekPlans(range);
  const fitnessMinutes = useFitnessMinutes(today);
  const checkins = useCheckins({ from: today, to: today });
  const stressSleep = useStressSleep(today);
  const nearWeek = weekStart <= addDays(startOfWeek(today), 7);

  const all = [workouts, history, lifeEvents, busy, joint, races, profile, weekPlans];
  const list = workouts.data ?? [];
  const week = weekPhaseOf(weekStart, races.data, profile.data ?? null, weekPlans.data, fitnessMinutes);

  return {
    today,
    myId: session?.userId,
    workouts: list,
    lifeEvents: lifeEvents.data ?? [],
    busyBlocks: busy.data ?? [],
    jointSessions: joint.data ?? [],
    races: races.data ?? [],
    profile: profile.data ?? null,
    summary: weekSummary(list, weekStart, today),
    phase: week.phase,
    weekPlan: week.plan,
    targetHours: week.targetHours,
    recentMinutes: recentWeeklyMinutes(history.data ?? [], weekStart, RECENT_WEEKS, addDays),
    fitnessMinutes,
    history: (history.data ?? []).filter((w) => w.status === 'completed'),
    checkinStress: checkins.data?.find((c) => c.date === today)?.stress ?? null,
    stressSleep: nearWeek ? stressSleep : null,
    isLoading: workouts.isLoading,
    error: workouts.error,
    isRefreshing: all.some((q) => q.isRefetching),
    refresh: async () => {
      await Promise.all(all.map((q) => q.refetch()));
    },
  };
}
