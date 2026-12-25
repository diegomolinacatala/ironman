/** Everything recipes and menus need to know about the athlete for some days. */
import { useMemo } from 'react';

import { useNutrition } from '@/data/queries';
import { addDays } from '@/domain/dates';
import { affinityOf, type Affinity } from '@/domain/recipeMatch';
import type { DateRange, NutritionLog } from '@/domain/types';
import { FREQUENT_DAYS } from '@/features/nutrition/frequentMeals';
import { useFuel, type Fuel } from '@/features/nutrition/useFuel';
import { useToday } from '@/lib/useToday';

const NO_LOGS: NutritionLog[] = [];

export interface FoodPlan extends Fuel {
  today: string;
  /** What they have logged lately (today included). */
  logs: readonly NutritionLog[];
  affinity: Affinity;
}

export function useFoodPlan(range: DateRange): FoodPlan {
  const today = useToday();
  const fuel = useFuel(range);
  const recent = useNutrition({ from: addDays(today, -FREQUENT_DAYS), to: today });
  const logs = recent.data ?? NO_LOGS;
  const affinity = useMemo(() => affinityOf(logs), [logs]);
  return {
    ...fuel,
    // Without the log an eaten dish would look pending and be logged twice.
    ready: fuel.ready && recent.data !== undefined,
    error: fuel.error ?? recent.error,
    refetch: () => {
      fuel.refetch();
      void recent.refetch();
    },
    today,
    logs,
    affinity,
  };
}
