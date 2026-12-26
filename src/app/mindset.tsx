import { useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';

import { useRaces, useWorkouts } from '@/data/queries';
import { postponeEntryPrompt } from '@/features/accessory/useEntryPrompt';
import { GREAT_SCORE } from '@/features/buddy/cheer';
import { MindsetSession } from '@/features/races/MindsetSession';
import { MINDSET_ROUTE, mindsetKey, preparationOf, preparationRange } from '@/features/races/mindsetModel';
import { setPendingFlags, usePendingFlags } from '@/features/today/pendingFlags';
import { closeModal } from '@/features/workouts/ModalClose';
import { useToday } from '@/lib/useToday';
import { Button, EmptyState, Loading, Screen } from '@/ui';

/**
 * /mindset?race=<id>: five minutes of mental preparation for an important race. Opens by itself from the day before
 * (`useMindsetPrompt` on Hoy), from the notification of that evening and from Carreras.
 */
export default function MindsetScreen() {
  const { race: raceId } = useLocalSearchParams<{ race?: string }>();
  const today = useToday();
  const races = useRaces();
  const workouts = useWorkouts(useMemo(() => preparationRange(today), [today]));
  const flags = usePendingFlags();
  const race = races.data?.find((r) => r.id === raceId);
  const preparation = useMemo(() => preparationOf(workouts.data ?? [], today, GREAT_SCORE), [workouts.data, today]);

  const postpone = () => {
    postponeEntryPrompt(MINDSET_ROUTE);
    closeModal();
  };

  if (races.isLoading || workouts.isLoading || !flags) {
    return (
      <Screen scroll={false} footer={<Button label="Ahora no" variant="ghost" fullWidth onPress={postpone} />}>
        <Loading />
      </Screen>
    );
  }
  if (!race) {
    return (
      <Screen footer={<Button label="Cerrar" size="lg" fullWidth onPress={closeModal} />}>
        <EmptyState title="Esta carrera ya no está." />
      </Screen>
    );
  }
  return (
    <MindsetSession
      race={race}
      preparation={preparation}
      onPostpone={postpone}
      onDone={(phrase) => {
        setPendingFlags({ mindset: { ...flags.mindset, [mindsetKey(race)]: phrase } });
        closeModal();
      }}
    />
  );
}
