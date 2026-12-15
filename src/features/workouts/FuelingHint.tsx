import { StyleSheet, View } from 'react-native';

import { fuelingHint, fuelingSchedule, fuelingScheduleText } from '@/domain/fueling';
import type { Workout } from '@/domain/types';
import { Disclosure, Text, fonts, space } from '@/ui';

export interface FuelingHintProps {
  workout: Pick<Workout, 'sport' | 'durationMin' | 'intensity'>;
}

/** One line («2 geles · 60 g/h»); open it for before / during / after (general guidance). */
export function FuelingHint({ workout }: FuelingHintProps) {
  const input = { sport: workout.sport, durationMin: workout.durationMin, intensity: workout.intensity };
  const hint = fuelingHint(input);
  const schedule = fuelingSchedule(input);
  const headline = schedule
    ? `${schedule.minutes.length === 1 ? '1 gel' : `${schedule.minutes.length} geles`} · ${hint.carbsPerHour} g/h`
    : hint.carbsPerHour
      ? `${hint.carbsPerHour} g/h de hidratos`
      : 'Antes y después';
  return (
    <Disclosure variant="plain" title="Nutrición" summary={headline}>
      <View style={styles.body}>
        <FuelLine label="Antes" text={hint.before} />
        {schedule ? <FuelLine label="Tomas" text={fuelingScheduleText(schedule)} /> : null}
        {/* With a schedule the generic g/h text repeats it; it still adds sodium and race practice on long or race-pace days. */}
        {hint.during && (!schedule || (hint.carbsPerHour ?? 0) >= 75 || workout.intensity === 'race') ? (
          <FuelLine label="Durante" text={hint.during} />
        ) : null}
        <FuelLine label="Después" text={hint.after} />
        <Text variant="caption" color="textMuted">
          Pautas generales, no consejo médico.
        </Text>
      </View>
    </Disclosure>
  );
}

function FuelLine({ label, text }: { label: string; text: string }) {
  return (
    <View style={styles.line}>
      <Text variant="caption" color="textMuted" style={styles.lineLabel}>
        {label}
      </Text>
      <Text variant="callout" style={styles.lineText}>
        {text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  body: { gap: space.md },
  line: { flexDirection: 'row', gap: space.md },
  lineLabel: { width: 64, paddingTop: 2, fontFamily: fonts.bodySemibold },
  lineText: { flex: 1 },
});
