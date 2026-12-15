import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { HABITS } from '@/domain/habitCatalog';
import type { HabitAnswers, HabitId } from '@/domain/types';
import { Button, Chip, Text, space } from '@/ui';

/** These two are about this morning; they share the group with yesterday's habits. */
const TODAY_HABITS: readonly HabitId[] = ['niggle', 'sick'];

export interface HabitChipsProps {
  questions: readonly HabitId[];
  answers: HabitAnswers;
  onToggle: (habit: HabitId, value: boolean) => void;
}

function Group({ title, ids, answers, onToggle }: { title: string; ids: readonly HabitId[]; answers: HabitAnswers; onToggle: HabitChipsProps['onToggle'] }) {
  if (ids.length === 0) return null;
  return (
    <View style={styles.group}>
      <Text variant="bodyStrong">{title}</Text>
      <View style={styles.chips} testID={`habits-${title}`}>
        {ids.map((id) => (
          <Chip key={id} label={HABITS[id].label} selected={answers[id] === true} onPress={() => onToggle(id, answers[id] !== true)} />
        ))}
      </View>
    </View>
  );
}

/**
 * The journal as one group of chips: on = yes, off = no. The two about this morning (molestia,
 * enfermo) come last: their «yes» changes the day's advice.
 */
export function HabitChips({ questions, answers, onToggle }: HabitChipsProps) {
  const today = questions.filter((id) => TODAY_HABITS.includes(id));
  const yesterday = questions.filter((id) => !TODAY_HABITS.includes(id));
  return (
    <View style={styles.root}>
      <Group title="Ayer y hoy" ids={[...yesterday, ...today]} answers={answers} onToggle={onToggle} />
      <Button label="Cambiar hábitos" variant="ghost" size="sm" onPress={() => router.push('/settings/journal')} style={styles.change} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: space.lg },
  group: { gap: space.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  change: { alignSelf: 'flex-start', marginLeft: -space.md },
});
