import { StyleSheet, View, useWindowDimensions } from 'react-native';

import type { Exercise, Figure } from '@/domain/gym/types';
import { useBuddyLook } from '@/features/buddy/buddyLook';
import { ExerciseFigure } from '@/features/gym/figure/ExerciseFigure';
import { MuscleMap } from '@/features/gym/muscles/MuscleMap';
import { Text, gutter, space } from '@/ui';

import { preventsText } from './libraryModel';

const MAX_FIGURE = 260;

/** How an exercise is done: the coach doing it, the words and the muscles. */
export function ExerciseGuide({ exercise, figure }: { exercise: Exercise; figure: Figure }) {
  const look = useBuddyLook();
  const width = Math.min(MAX_FIGURE, useWindowDimensions().width - 2 * gutter);
  const { primary, secondary } = exercise.muscles;
  const prevents = preventsText(exercise.id);
  return (
    <View style={styles.guide}>
      <View style={styles.centred}>
        <ExerciseFigure animation={exercise.animation} look={look} width={width} />
      </View>
      {prevents ? <Text color="textMuted">{prevents}</Text> : null}
      <Text>{exercise.setup}</Text>
      <View style={styles.steps}>
        {exercise.steps.map((step, i) => (
          <View key={step} style={styles.step} accessible accessibilityLabel={`${i + 1}. ${step}`}>
            <Text variant="bodyStrong" style={styles.number}>
              {i + 1}.
            </Text>
            <Text style={styles.flex}>{step}</Text>
          </View>
        ))}
      </View>
      <Text variant="bodyStrong">{exercise.care}</Text>
      <View style={styles.centred}>
        <MuscleMap figure={figure} primary={primary} secondary={secondary} width={176} legend />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  guide: { gap: space.lg },
  centred: { alignItems: 'center' },
  steps: { gap: space.sm },
  step: { flexDirection: 'row', gap: space.sm },
  // The same for «1.» and «2.», at any text size.
  number: { minWidth: 20 },
  flex: { flex: 1 },
});
