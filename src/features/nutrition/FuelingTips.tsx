import { fuelSentence } from '@/domain/fueling';
import type { ISODate, Workout } from '@/domain/types';
import { workoutsOn } from '@/features/today/selectors';
import { FuelStrip } from '@/features/workouts/FuelIcon';
import { sessionDataLine } from '@/features/workouts/SessionRow';
import { useFuelSheet } from '@/features/workouts/useSessionFuel';
import { List, ListRow, Section, sportIcon, useTheme } from '@/ui';

/** «Antes, durante y después»: the day's sessions that ask for something, with the icons of their card; a tap opens the amounts. */
export function FuelingTips({ workouts, date }: { workouts: readonly Workout[]; date: ISODate }) {
  const { colors, sport } = useTheme();
  const fuel = useFuelSheet(workouts);
  const rows = workoutsOn(workouts, date)
    .map((workout) => ({ workout, items: fuel.of(workout) }))
    .filter(({ items }) => items.length > 0);
  if (rows.length === 0) return null;
  return (
    <Section title="Antes, durante y después">
      <List>
        {rows.map(({ workout, items }) => (
          <ListRow
            key={workout.id}
            icon={sportIcon(workout.sport)}
            iconColor={sport(workout.sport).base}
            title={workout.title}
            subtitle={sessionDataLine(workout)}
            below={{ element: <FuelStrip items={items} color={colors.text} />, label: fuelSentence(items) }}
            onPress={() => fuel.open(workout)}
          />
        ))}
      </List>
      {fuel.element}
    </Section>
  );
}
