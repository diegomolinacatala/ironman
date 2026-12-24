import type { ReactNode } from 'react';

import { useNutritionProfile, useRaces, useWeather } from '@/data/queries';
import { workoutFuel, type FuelItem } from '@/domain/fueling';
import type { Workout } from '@/domain/types';
import { useNow } from '@/lib/useNow';
import { Sheet, useSheetTarget } from '@/ui';

import { FuelDetail } from './FuelDetail';

/** What to eat and drink around a session, from «Tu alimentación», the forecast and the races. `sessions`: the ones known for the same day. */
export function useSessionFuel(sessions: readonly Workout[]): (workout: Workout) => readonly FuelItem[] {
  const profile = useNutritionProfile();
  const hours = useWeather().data?.hours ?? [];
  const races = useRaces();
  const now = useNow();
  return (workout) =>
    // While they load, nothing: a gel must not turn into guava before the athlete's eyes.
    // Nor on race day without the races: training amounts are not for it.
    profile.isPending || races.isPending || (workout.intensity === 'race' && !races.data)
      ? []
      : // Never told is not «no allergies», and neither is a failed load: amounts, no foods.
        workoutFuel(workout, { profile: profile.data ?? null, hours, races: races.data ?? [], sessions }, now);
}

export interface FuelSheet {
  of: (workout: Workout) => readonly FuelItem[];
  open: (workout: Workout) => void;
  /** Render it once, outside the cards. */
  element: ReactNode;
}

/** The icons of each session and the sheet they open. */
export function useFuelSheet(sessions: readonly Workout[]): FuelSheet {
  const of = useSessionFuel(sessions);
  const sheet = useSheetTarget<Workout>();
  // As it is now: it may have been moved or done with the sheet open.
  const workout = sessions.find((w) => w.id === sheet.value?.id) ?? sheet.value;
  const items = workout ? of(workout) : [];
  return {
    of,
    open: sheet.open,
    element: workout ? (
      <Sheet visible={sheet.visible && items.length > 0} onClose={sheet.close} overline={workout.title} title="Nutrición">
        <FuelDetail items={items} onLeave={sheet.close} />
      </Sheet>
    ) : null,
  };
}
