import { StyleSheet, View } from 'react-native';

import { useExerciseLogs } from '@/data/queries';
import { sessionFeel, stepLines, type StepLine } from '@/domain/prescription';
import type { RaceDistance, Thresholds, Workout } from '@/domain/types';
import { setsText } from '@/features/gym/library/libraryModel';
import { List, Section, Text, space } from '@/ui';

import { a11ySentences } from '../format';
import { spacedAmount } from './sentences';

export interface StepsSectionProps {
  workout: Workout;
  thresholds: Thresholds | null;
  raceDistance: RaceDistance | null;
}

const AMOUNT_WIDTH = 84;

function targetText(line: StepLine): string {
  return [line.zone, ...line.targets].filter(Boolean).join(' · ');
}

function StepRow({ line }: { line: StepLine }) {
  const targets = targetText(line);
  const label = a11ySentences([`${line.amount} ${line.label}`.trim(), line.zone ? `Zona ${line.zone}` : '', line.targets.join(', '), line.cue, line.note]);
  return (
    <View accessible accessibilityLabel={label} style={styles.row}>
      <Text variant="metricSmall" style={styles.amount} numberOfLines={1} adjustsFontSizeToFit>
        {spacedAmount(line.amount) || '·'}
      </Text>
      <View style={styles.body}>
        <Text variant="bodyStrong">{line.label}</Text>
        {targets ? (
          <Text variant="callout" style={styles.tabular}>
            {targets}
          </Text>
        ) : null}
        {line.cue ? (
          <Text variant="caption" color="textMuted">
            {line.cue}
          </Text>
        ) : null}
        {line.note ? (
          <Text variant="caption" color="textMuted">
            {line.note}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

/** An exercise of a session done: also the sets that were logged. */
function DoneRow({ line, workoutId, exerciseId }: { line: StepLine; workoutId: string; exerciseId: string }) {
  const log = useExerciseLogs().data?.find((l) => l.workoutId === workoutId && l.exerciseId === exerciseId);
  return <StepRow line={log ? { ...line, targets: [...line.targets, `Hecho: ${setsText(log.sets)}`] } : line} />;
}

/** «Pasos»: one row per step, repeats grouped («3 × 8'»); a session without steps says how it should feel. */
export function StepsSection({ workout, thresholds, raceDistance }: StepsSectionProps) {
  if (workout.sport === 'rest') return null;
  if (workout.steps.length === 0) {
    const feel = sessionFeel(workout, thresholds, { raceDistance });
    return feel ? <Text variant="body">{feel}</Text> : null;
  }
  const lines = stepLines(workout, thresholds, { raceDistance });
  const info = lines.some((line) => line.zone) ? 'zones' : lines.some((line) => line.targets.length > 0) ? 'rpe' : undefined;
  return (
    <Section title="Pasos" info={info}>
      <List>
        {lines.map((line, index) => (
          workout.status === 'completed' && workout.steps[index]?.exercise ? (
            <DoneRow key={`${index}-${line.kind}`} line={line} workoutId={workout.id} exerciseId={workout.steps[index].exercise} />
          ) : (
            <StepRow key={`${index}-${line.kind}`} line={line} />
          )
        ))}
      </List>
    </Section>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md },
  amount: { width: AMOUNT_WIDTH },
  body: { flex: 1, gap: 2 },
  tabular: { fontVariant: ['tabular-nums'] },
});
