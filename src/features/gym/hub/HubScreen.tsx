import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { useAuth } from '@/data/context';
import { useExerciseLogs, useMyGymLives, useWorkouts } from '@/data/queries';
import { formatDuration } from '@/domain/dates';
import { MuscleMap } from '@/features/gym/muscles/MuscleMap';
import { RestrictionNote } from '@/features/gym/table/RestrictionNote';
import { useTableInput } from '@/features/gym/useTableInput';
import { useToday } from '@/lib/useToday';
import { Button, ErrorNotice, List, ListRow, Loading, Screen, Section, sportIcon, useTheme } from '@/ui';

import { liveRow, weekMuscles } from './hubModel';
import { MakeTable } from './MakeTable';
import { useHalfway } from './useHalfway';

/** «Fuerza y movilidad»: go on with what is open, or make a table with one tap. */
export function HubScreen() {
  const theme = useTheme();
  const userId = useAuth().session?.userId;
  const today = useToday();
  const lives = useMyGymLives();
  const day = useWorkouts({ from: today, to: today });
  const logs = useExerciseLogs();
  const athlete = useTableInput();

  const planned = (day.data ?? []).filter((w) => w.status === 'planned' && (w.sport === 'strength' || w.sport === 'mobility'));
  const resting = athlete.restriction?.noTraining ?? false;
  // On a day to rest the list is not shown.
  const halfway = useHalfway(resting, resting ? [] : lives.data);
  const muscles = weekMuscles(logs.data ?? [], today);

  if (athlete.isLoading || halfway === undefined) {
    return (
      <Screen inSheet>
        <Loading label="Cargando" />
      </Screen>
    );
  }
  return (
    <Screen
      inSheet
      onRefresh={() => {
        void lives.refetch();
        void day.refetch();
        void logs.refetch();
        athlete.retry();
      }}
      refreshing={logs.isRefetching || lives.isRefetching}>
      {halfway.map((way, i) => (
        <Button key={i} {...way} variant={i === 0 ? 'primary' : 'secondary'} size="lg" fullWidth />
      ))}
      {athlete.restriction?.noTraining ? (
        <RestrictionNote {...athlete.restriction} />
      ) : (
        <>
          {lives.data && lives.data.length > 0 ? (
            <List>
              {lives.data.map((l) => (
                <ListRow key={l.id} icon="together" {...liveRow(l, userId)} onPress={() => router.push(`/gym/live/${l.id}`)} />
              ))}
            </List>
          ) : null}
          {planned.length > 0 ? (
            <Section title="Hoy">
              <List inset={54}>
                {planned.map((w) => (
                  <ListRow
                    key={w.id}
                    icon={sportIcon(w.sport)}
                    iconColor={theme.sport(w.sport).base}
                    title={w.title}
                    value={formatDuration(w.durationMin)}
                    onPress={() => router.push(`/gym/table?workoutId=${w.id}`)}
                  />
                ))}
              </List>
            </Section>
          ) : null}
          {athlete.incomplete ? <ErrorNotice message="No se han podido cargar todos tus datos." onRetry={athlete.retry} /> : null}
          {/* The form starts again with the settings once they are there or change. */}
          <MakeTable key={JSON.stringify(athlete.settings)} initial={athlete.settings} first={!athlete.hasSettings} secondary={halfway.length > 0} />
        </>
      )}
      {muscles ? (
        <Section title="Últimos 7 días">
          <View style={styles.map}>
            <MuscleMap figure={athlete.settings.figure} {...muscles} width={208} legend />
          </View>
        </Section>
      ) : null}
      <List inset={54}>
        <ListRow icon="list" title="Ejercicios" onPress={() => router.push('/gym/exercises')} />
        <ListRow icon="settings" title="Ajustes" onPress={() => router.push('/settings/gym')} />
      </List>
    </Screen>
  );
}

const styles = StyleSheet.create({ map: { alignItems: 'center' } });
