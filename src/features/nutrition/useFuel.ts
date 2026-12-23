/** What each day asks for: the athlete's weight, their sessions and their races. */
import { useMemo } from 'react';

import { useNutritionProfile, useRaces, useWorkouts } from '@/data/queries';
import type { NeedOf } from '@/domain/menuPlan';
import { dayTarget, fuelLevel } from '@/domain/nutritionTargets';
import { DEFAULT_NUTRITION_PROFILE } from '@/domain/recipeMatch';
import type { DateRange, NutritionProfile } from '@/domain/types';

export interface Fuel {
  profile: NutritionProfile;
  /** «Tu alimentación» has been filled in at least once. */
  hasProfile: boolean;
  needOf: NeedOf;
  /** Sessions, races and profile have arrived: before that a level would be made up. */
  ready: boolean;
  error: unknown;
  refetch: () => void;
}

export function useFuel(range: DateRange): Fuel {
  const profileQuery = useNutritionProfile();
  const workouts = useWorkouts(range);
  const races = useRaces();
  const profile = profileQuery.data ?? DEFAULT_NUTRITION_PROFILE;
  const { weightKg } = profile;
  const sessions = workouts.data;
  const raceList = races.data;
  const needOf = useMemo<NeedOf>(
    () => (date) => {
      const level = fuelLevel(date, sessions ?? [], raceList ?? []);
      return { level, target: dayTarget(weightKg, level) };
    },
    [sessions, raceList, weightKg],
  );
  return {
    profile,
    hasProfile: Boolean(profileQuery.data),
    needOf,
    ready: profileQuery.data !== undefined && sessions !== undefined && raceList !== undefined,
    error: profileQuery.error ?? workouts.error ?? races.error,
    refetch: () => {
      void profileQuery.refetch();
      void workouts.refetch();
      void races.refetch();
    },
  };
}
