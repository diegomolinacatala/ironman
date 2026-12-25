import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { useExerciseLogs, useGymSettings } from '@/data/queries';
import { formatDayLabel } from '@/domain/dates';
import { exerciseById } from '@/domain/gym/catalogue';
import type { Exercise } from '@/domain/gym/types';
import { useBuddyLook } from '@/features/buddy/buddyLook';
import { equipmentText } from '@/features/gym/settings/gymOptions';
import { kgText } from '@/features/gym/table/tableModel';
import { LineChart } from '@/features/progress/LineChart';
import { errorMessage } from '@/lib/logger';
import { useToday } from '@/lib/useToday';
import { Button, Card, EmptyState, ErrorNotice, List, ListRow, Metric, Screen, Section, Text, space } from '@/ui';

import { ExerciseGuide } from './ExerciseGuide';
import { marksOf } from './libraryModel';

export function ExerciseScreen({ id }: { id: string }) {
  const settings = useGymSettings();
  const look = useBuddyLook();
  const exercise = exerciseById(id);
  if (!exercise) {
    return (
      <Screen inSheet>
        <EmptyState title="Ese ejercicio ya no está." action={<Button label="Ejercicios" variant="secondary" onPress={() => router.replace('/gym/exercises')} />} />
      </Screen>
    );
  }
  const other = (title: string, otherId: string | undefined) => {
    const to = otherId ? exerciseById(otherId) : undefined;
    return to ? <ListRow title={title} subtitle={to.name} onPress={() => router.push(`/gym/exercise/${to.id}`)} /> : null;
  };
  return (
    <Screen inSheet>
      <Text variant="title" accessibilityRole="header">
        {exercise.name}
      </Text>
      <ExerciseGuide exercise={exercise} figure={settings.data?.figure ?? look.body} />
      <List>
        <ListRow title="Material" subtitle={equipmentText(exercise.equipment)} />
        {other('Más fácil', exercise.easier)}
        {other('Más difícil', exercise.harder)}
      </List>
      <MyWeights exercise={exercise} />
    </Screen>
  );
}

/** What the athlete did of it: nothing until there is something. */
function MyWeights({ exercise }: { exercise: Exercise }) {
  const today = useToday();
  const logs = useExerciseLogs();
  if (logs.error && !logs.data) return <ErrorNotice message={errorMessage(logs.error)} onRetry={() => void logs.refetch()} />;
  const marks = marksOf(exercise.id, logs.data ?? []);
  if (!marks) return null;
  const best = marks.best === null ? null : String(marks.best).replace('.', ',');
  const first = marks.line[0] ?? 0;
  const last = marks.line.at(-1) ?? 0;
  return (
    <Section title={best ? 'Mis pesos' : 'Mis series'}>
      {best ? (
        <Card>
          <Metric value={best} unit="kg" label="Mejor peso" />
          {marks.line.length > 1 ? (
            <View accessible accessibilityRole="image" accessibilityLabel={`De ${kgText(first)} a ${kgText(last)} en ${marks.line.length} sesiones`} style={styles.chart}>
              <LineChart values={marks.line} height={64} />
            </View>
          ) : null}
        </Card>
      ) : null}
      <List>
        {marks.last.map((session) => (
          <ListRow key={session.id} title={session.text} subtitle={formatDayLabel(session.date, today)} />
        ))}
      </List>
    </Section>
  );
}

const styles = StyleSheet.create({ chart: { marginTop: space.md } });
