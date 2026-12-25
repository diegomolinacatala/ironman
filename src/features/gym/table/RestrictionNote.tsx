import type { TodayRestriction } from '@/features/gym/useTableInput';
import { Section, Text } from '@/ui';

/** What an injury or an illness asks for today: above the table, or in its place when it is to rest. */
export function RestrictionNote({ noTraining, note }: TodayRestriction) {
  return noTraining ? (
    <Section title="Hoy, sin fuerza ni movilidad">
      <Text>{note}</Text>
    </Section>
  ) : (
    <Text variant="callout" color="textMuted">
      {note}
    </Text>
  );
}
