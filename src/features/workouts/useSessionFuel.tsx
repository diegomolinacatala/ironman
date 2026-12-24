import type { ReactNode } from 'react';

import { useNutritionProfile, useRaces, useWeather } from '@/data/queries';
import { workoutFuel, type FuelItem } from '@/domain/fueling';
import { DEFAULT_NUTRITION_PROFILE } from '@/domain/recipeMatch';
import type { NutritionProfile, Workout } from '@/domain/types';
import { useNow } from '@/lib/useNow';
import { Sheet, useSheetTarget } from '@/ui';

import { FuelDetail } from './FuelDetail';

export interface SessionFuel {
  of: (workout: Workout) => readonly FuelItem[];
  /** «Tu alimentación»; null when it could not be read. */
  profile: NutritionProfile | null;
}

/** What to eat and drink around each session, from «Tu alimentación», the forecast and the races. `sessions`: the ones known for the same day. */
export function useSessionFuel(sessions: readonly Workout[]): SessionFuel {
  const query = useNutritionProfile();
  const hours = useWeather().data?.hours ?? [];
  const races = useRaces().data ?? [];
  const now = useNow();
  // Never told = no restrictions, like the menu. Failed to load = unknown: amounts, no foods.
  const profile = query.data === undefined ? null : (query.data ?? DEFAULT_NUTRITION_PROFILE);
  return {
    profile,
    // While it loads, nothing: a gel must not turn into guava before the athlete's eyes.
    of: (workout) => (query.isPending ? [] : workoutFuel(workout, { profile, hours, races, sessions }, now)),
  };
}

export interface FuelSheet extends Pick<SessionFuel, 'of'> {
  open: (workout: Workout) => void;
  /** Render it once, outside the cards. */
  element: ReactNode;
}

/** The icons of each session and the sheet they open. */
export function useFuelSheet(sessions: readonly Workout[]): FuelSheet {
  const { of, profile } = useSessionFuel(sessions);
  const sheet = useSheetTarget<Workout>();
  return {
    of,
    open: sheet.open,
    element: sheet.value ? (
      <Sheet visible={sheet.visible} onClose={sheet.close} overline={sheet.value.title} title="Nutrición">
        <FuelDetail items={of(sheet.value)} profile={profile} />
      </Sheet>
    ) : null,
  };
}
