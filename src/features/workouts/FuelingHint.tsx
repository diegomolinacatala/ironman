import { useWorkouts } from '@/data/queries';
import type { Workout } from '@/domain/types';
import { Card, Section } from '@/ui';

import { FuelDetail } from './FuelDetail';
import { useSessionFuel } from './useSessionFuel';

/** «Nutrición» on the session screen: the icons of its card with their amounts; nothing when there is nothing to eat. */
export function FuelingHint({ workout }: { workout: Workout }) {
  // The other sessions of that day move the meal before and the recovery, as on Hoy.
  const day = useWorkouts({ from: workout.date, to: workout.date }).data ?? [];
  const { of, profile } = useSessionFuel(day);
  const items = of(workout);
  if (items.length === 0) return null;
  return (
    <Section title="Nutrición">
      <Card>
        <FuelDetail items={items} profile={profile} />
      </Card>
    </Section>
  );
}
