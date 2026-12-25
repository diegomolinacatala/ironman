import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useExerciseLogs } from '@/data/queries';
import { formatDuration, groupThousands } from '@/domain/dates';
import { resultsOf, summaryOf } from '@/domain/gym/session';
import type { UUID } from '@/domain/types';
import { RpePicker } from '@/features/workouts/CompleteSheet';
import type { Rpe } from '@/features/workouts/rpe';
import { errorMessage, logger } from '@/lib/logger';
import { Button, ErrorNotice, List, ListRow, Metric, Screen, Section, gutter, haptics, space } from '@/ui';

import { MuscleMap } from '../muscles/MuscleMap';
import { musclesOf } from '../muscles/muscleModel';
import type { Felt, SessionDriver } from './driver';
import { gainsOf } from './sessionModel';

export interface SessionEndProps {
  driver: SessionDriver;
  /** `exercise_logs.sessionId`: what was saved before is not «last time». */
  sessionId: string;
  /** It was finished without coverage: saved as soon as it is opened again. */
  pending: Felt | null;
  onSaved: (workoutId: UUID | null) => void;
  onClose: () => void;
}

/** What has been done, how it felt, and saving it. */
export function SessionEnd({ driver, sessionId, pending, onSaved, onClose }: SessionEndProps) {
  const insets = useSafeAreaInsets();
  const logs = useExerciseLogs().data;
  const [rpe, setRpe] = useState<Rpe | null>((pending?.rpe as Rpe | undefined) ?? null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { env, state, me, people, save, leave } = driver;

  const submit = async (felt: Felt) => {
    setSaving(true);
    setError(null);
    try {
      const workoutId = await save(felt);
      haptics.success();
      onSaved(workoutId ?? null);
    } catch (e) {
      logger.warn('gym: the session was not saved', e);
      setError(`${errorMessage(e)} Sigue guardada en este teléfono.`);
      setSaving(false);
    }
  };
  const again = useRef(pending ? () => void submit(pending) : null);
  useEffect(() => {
    again.current?.();
    again.current = null;
  }, []);

  if (!env || !state) return null;
  const { minutes, members } = summaryOf(env, state);
  const mine = members.find((m) => m.member === me);
  const { logs: done } = resultsOf(env, state, me);
  const { primary, secondary } = musclesOf(done.map((l) => ({ exerciseId: l.exerciseId, sets: l.sets.length })), env.exercise);
  const gains = gainsOf(done, logs ?? [], sessionId);
  const others = members.filter((m) => m.member !== me && m.sets > 0);
  const amount = (sets: number, kg: number) => [`${sets} ${sets === 1 ? 'serie' : 'series'}`, kg > 0 ? `${groupThousands(kg)} kg` : ''].filter(Boolean).join(' · ');
  const nothing = done.length === 0;
  return (
    <Screen
      title={nothing ? 'Sin series hechas' : 'Hecho'}
      contentStyle={{ paddingLeft: insets.left + gutter, paddingRight: insets.right + gutter }}
      footer={
        <View style={styles.footer}>
          {error ? <ErrorNotice message={error} /> : null}
          {nothing ? (
            <Button label="Cerrar" size="lg" fullWidth onPress={() => void leave().then(onClose)} />
          ) : (
            <Button label="Guardar" size="lg" fullWidth loading={saving} onPress={() => void submit(rpe === null ? {} : { rpe })} />
          )}
          {error ? <Button label="Más tarde" variant="ghost" fullWidth onPress={onClose} /> : null}
        </View>
      }>
      {nothing || !mine ? null : (
        <>
          <View style={styles.metrics}>
            <Metric value={formatDuration(minutes)} label="Tiempo" />
            <Metric value={String(mine.sets)} label={mine.sets === 1 ? 'Serie' : 'Series'} />
            {mine.kg > 0 ? <Metric value={groupThousands(mine.kg)} unit="kg" label="Movidos" /> : null}
          </View>
          <RpePicker value={rpe} onChange={setRpe} />
          {gains.length > 0 ? (
            <Section title="Más que la última vez">
              <List>
                {gains.map(({ exerciseId, text }) => (
                  <ListRow key={exerciseId} title={env.exercise(exerciseId)?.name ?? exerciseId} value={text} />
                ))}
              </List>
            </Section>
          ) : null}
          {others.length > 0 ? (
            <Section title="Contigo">
              <List>
                {others.map((m) => (
                  <ListRow key={m.member} title={people[m.member]?.name ?? ''} value={amount(m.sets, m.kg)} />
                ))}
              </List>
            </Section>
          ) : null}
          <Section title="Músculos">
            <View style={styles.centred}>
              <MuscleMap figure={people[me]?.figure ?? 'man'} primary={primary} secondary={secondary} width={260} legend />
            </View>
          </Section>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  footer: { gap: space.sm },
  metrics: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space.xxl, rowGap: space.md },
  centred: { alignItems: 'center' },
});
