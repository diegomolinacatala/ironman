/**
 * Loads and derives everything Progreso shows (week, form, recovery, today's nutrition, the
 * next race with its predicted time and the zone-review suggestion).
 */
import { useMemo } from 'react';

import { useLifeEvents, useMetrics, useNutrition, useProfile, useRaces, useWorkouts } from '@/data/queries';
import { nextRace, phaseFor } from '@/domain/periodization';
import { reviewTrend, type ReviewTrend } from '@/domain/review';
import type { ISODate, Race } from '@/domain/types';
import { dayTotals, type DayTotals } from '@/features/nutrition/nutritionModel';
import { predictedFinish } from '@/features/races/racePlanModel';
import { useFitnessMinutes } from '@/features/week/useFitnessMinutes';
import { errorMessage } from '@/lib/logger';

import { buildPmcSeries, pmcRanges, type PmcSeries } from './pmcModel';
import { buildRecoverySeries, recoveryRange, type RecoverySeries } from './recoveryModel';
import { buildVolumeWeeks, type VolumeWeek } from './volumeModel';

export interface ProgressData {
  pmc: PmcSeries | null;
  volume: VolumeWeek[];
  recovery: RecoverySeries[] | null;
  racesLoaded: boolean;
  /** Races from today on. */
  upcomingRaces: number;
  race: Race | null;
  /** Predicted finish of the next race («5:01–5:29»), null without thresholds or legs. */
  predicted: string | null;
  phase: ReturnType<typeof phaseFor> | null;
  /** Easy sessions that keep coming out harder than planned: suggest reviewing the zones. */
  zoneTrend: ReviewTrend | null;
  /** Today's nutrition log summary (null until loaded). */
  nutrition: { totals: DayTotals; entries: number } | null;
  isLoading: boolean;
  error: string | null;
  isRefetching: boolean;
  refetch: () => void;
}

export function useProgressData(today: ISODate): ProgressData {
  const { fetch } = pmcRanges(today);
  const workouts = useWorkouts(fetch);
  const events = useLifeEvents(fetch);
  const metrics = useMetrics(recoveryRange(today));
  const races = useRaces();
  const meals = useNutrition({ from: today, to: today });
  // The phase in the header: the same short-notice plan as Plan → General.
  const profile = useProfile();
  const fitness = useFitnessMinutes(today);

  const pmc = useMemo(
    () => (workouts.data ? buildPmcSeries({ workouts: workouts.data, events: events.data ?? [], today }) : null),
    [workouts.data, events.data, today],
  );
  const volume = useMemo(() => (workouts.data ? buildVolumeWeeks(workouts.data, today) : []), [workouts.data, today]);
  const recovery = useMemo(() => metrics.data ? buildRecoverySeries(metrics.data, today) : null, [metrics.data, today]);
  const nutrition = useMemo(
    () => (meals.data ? { totals: dayTotals(meals.data), entries: meals.data.length } : null),
    [meals.data],
  );
  const raceList = races.data ?? [];
  const race = nextRace(raceList, today);
  const phase = raceList.length > 0 ? phaseFor(today, raceList, { level: profile.data?.level, recentWeeklyMinutes: fitness }) : null;
  const raceDistance = race?.distance ?? null;
  const predicted = useMemo(
    () => (race ? predictedFinish(race, profile.data, workouts.data) : null),
    [race, profile.data, workouts.data],
  );
  const thresholds = profile.data?.thresholds ?? null;
  // Waits for the profile: without its thresholds the HR check would be skipped for a moment.
  const profileReady = !profile.isLoading;
  const zoneTrend = useMemo(
    () => (workouts.data && profileReady ? reviewTrend(workouts.data, thresholds, { today, raceDistance }) : null),
    [workouts.data, profileReady, thresholds, today, raceDistance],
  );

  // A failed meals query must not read as "Nada apuntado hoy".
  const firstError = workouts.error ?? events.error ?? metrics.error ?? races.error ?? meals.error;
  return {
    pmc,
    volume,
    recovery,
    race,
    predicted,
    racesLoaded: races.data != null,
    upcomingRaces: raceList.filter((r) => r.date >= today).length,
    phase,
    zoneTrend,
    nutrition,
    // Metrics too: otherwise Recuperación shows "sin datos" before they arrive.
    isLoading: workouts.isLoading || races.isLoading || metrics.isLoading,
    error: firstError ? errorMessage(firstError, 'No se ha podido cargar tu progreso.') : null,
    isRefetching: workouts.isRefetching || events.isRefetching || races.isRefetching || metrics.isRefetching || meals.isRefetching,
    refetch: () => {
      void workouts.refetch();
      void events.refetch();
      void metrics.refetch();
      void races.refetch();
      void meals.refetch();
    },
  };
}
