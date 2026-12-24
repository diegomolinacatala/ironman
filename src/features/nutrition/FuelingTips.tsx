import { formatDuration } from '@/domain/dates';
import { fuelSentence } from '@/domain/fueling';
import { intensityLabel } from '@/domain/labels';
import type { ISODate, Workout } from '@/domain/types';
import { FuelStrip } from '@/features/workouts/FuelIcon';
import { useFuelSheet } from '@/features/workouts/useSessionFuel';
import { List, ListRow, Section, sportIcon, useTheme } from '@/ui';

import { fuelingSessions } from './nutritionModel';

/** «Combustible»: the day's sessions that ask for something, with the icons of their card; a tap opens the amounts. */
export function FuelingTips({ workouts, date }: { workouts: readonly Workout[]; date: ISODate }) {
  const { colors, sport } = useTheme();
  const fuel = useFuelSheet(workouts);
  const rows = fuelingSessions(workouts, date)
    .map((workout) => ({ workout, items: fuel.of(workout) }))
    .filter(({ items }) => items.length > 0);
  if (rows.length === 0) return null;
  return (
    <Section title="Combustible">
      <List>
        {rows.map(({ workout, items }) => (
          <ListRow
            key={workout.id}
            icon={sportIcon(workout.sport)}
            iconColor={sport(workout.sport).base}
            title={workout.title}
            subtitle={`${formatDuration(workout.durationMin)} · ${intensityLabel(workout.intensity)}`}
            right={<FuelStrip items={items} color={colors.text} />}
            // Not drawn (`right` takes its place): it is what VoiceOver reads for the icons.
            value={fuelSentence(items)}
            onPress={() => fuel.open(workout)}
          />
        ))}
      </List>
      {fuel.element}
    </Section>
  );
}
