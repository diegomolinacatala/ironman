import { StyleSheet, View } from 'react-native';

import type { IllnessSignal } from '@/domain/illness';
import type { HabitId, Score5 } from '@/domain/types';
import { space } from '@/ui';

import type { CheckinFormState } from './checkinForm';
import { HabitChips } from './HabitChips';
import { IllnessQuestion } from './IllnessQuestion';
import { ScaleSelector } from './ScaleSelector';

export const SLEEP_WORDS = ['Fatal', 'Mal', 'Normal', 'Bien', 'Genial'] as const;
export const LEGS_WORDS = ['Volando', 'Frescas', 'Normales', 'Cargadas', 'Rotas'] as const;

export interface CheckinBodyProps {
  state: CheckinFormState;
  /** Last night's signal that words the illness question; null when only an earlier answer is left. */
  illness: IllnessSignal | null;
  onSleep: (value: Score5) => void;
  onLegs: (value: Score5) => void;
  onIllness: (value: NonNullable<CheckinFormState['illnessAnswer']>) => void;
  onHabit: (habit: HabitId, value: boolean) => void;
}

/** What the morning sheet and the full check-in share: illness question, Sueño, Piernas and the habit chips. */
export function CheckinBody({ state, illness, onSleep, onLegs, onIllness, onHabit }: CheckinBodyProps) {
  return (
    <View style={styles.root}>
      {state.illnessAsked ? <IllnessQuestion signal={illness} value={state.illnessAnswer} onChange={onIllness} /> : null}
      <ScaleSelector label="Sueño" words={SLEEP_WORDS} value={state.sleepQuality} onChange={onSleep} />
      <ScaleSelector label="Piernas" reversed words={LEGS_WORDS} value={state.fatigue} onChange={onLegs} />
      <HabitChips questions={state.questions} answers={state.habits} onToggle={onHabit} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: space.xl },
});
