/** One of the rides proposed for a bike session: map, height, where each effort falls and the GPX. */
import { Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';

import { useWorkout } from '@/data/queries';
import { formatDuration } from '@/domain/dates';
import { rideGpx, rideLine, rideName, type RideFit, type RideSession } from '@/domain/rideRoutes';
import type { Workout } from '@/domain/types';
import { RideMap } from '@/features/rides/RideMap';
import { RideProfile } from '@/features/rides/RideProfile';
import { effortData, effortName, rideData, rideReason, rideStops } from '@/features/rides/rideText';
import { shareGpx } from '@/features/rides/shareGpx';
import { useRideProposals } from '@/features/rides/useRideProposals';
import { errorMessage } from '@/lib/logger';
import { Button, EmptyState, ErrorNotice, List, ListRow, Loading, Screen, Section, Stack as Column, Text } from '@/ui';

export default function RideRouteScreen() {
  const { id, ride } = useLocalSearchParams<{ id?: string; ride?: string }>();
  const workout = useWorkout(id);
  if (workout.data) return <Proposed workout={workout.data} ride={ride} />;
  return (
    <Screen inSheet>
      {workout.isLoading ? <Loading /> : null}
      {workout.error ? <ErrorNotice message={errorMessage(workout.error)} onRetry={() => void workout.refetch()} /> : null}
      {!workout.isLoading && !workout.error ? <EmptyState title="Entreno no encontrado" /> : null}
    </Screen>
  );
}

function Proposed({ workout, ride }: { workout: Workout; ride: string | undefined }) {
  const { state, rides, session, error, retry } = useRideProposals(workout);
  const fit = rides.find((r) => r.track.id === ride);
  if (fit && session) return <Ride fit={fit} session={session} />;
  return (
    <Screen inSheet>
      {state === 'searching' ? <Loading label="Buscando rutas" /> : null}
      {state === 'error' ? <ErrorNotice message={error ?? ''} onRetry={retry} /> : null}
      {state !== 'searching' && state !== 'error' ? <EmptyState title="Esta ruta ya no encaja con la sesión." /> : null}
    </Screen>
  );
}

function Ride({ fit, session }: { fit: RideFit; session: RideSession }) {
  const [problem, setProblem] = useState<string | null>(null);
  const line = useMemo(() => rideLine(fit), [fit]);
  const name = rideName(fit);
  const share = async () => {
    setProblem(null);
    try {
      await shareGpx(`Ruta ${name}`, rideGpx(fit, `RoadTo: ${name}`, session.efforts.map((_, i) => effortName(session, i))));
    } catch (e) {
      setProblem(errorMessage(e));
    }
  };
  return (
    <Screen inSheet title={name} footer={<Button label="Compartir GPX" size="lg" fullWidth onPress={() => void share()} />}>
      <Stack.Screen options={{ title: '' }} />
      {problem ? <ErrorNotice message={problem} /> : null}
      <Column gap="md">
        <Text variant="callout" color="textMuted">
          {rideData(fit)}
        </Text>
        <Text variant="body">{rideReason(fit, session)}</Text>
      </Column>
      <RideMap fit={fit} line={line} />
      <Section title="Perfil">
        <RideProfile fit={fit} line={line} />
      </Section>
      {fit.efforts.length > 0 ? (
        <Section title={fit.efforts.length === 1 ? undefined : session.climbs ? 'Subidas' : 'Series'}>
          <List>
            {fit.efforts.map((effort, i) => (
              <ListRow key={effort.from} title={effortName(session, i)} subtitle={effortData(fit, effort)} value={formatDuration(effort.seconds / 60)} />
            ))}
          </List>
        </Section>
      ) : null}
      <Text variant="caption" color="textMuted">
        {`${rideStops(fit)} Puede faltar alguno: los datos son de © OpenStreetMap y la ruta la calcula Valhalla (FOSSGIS).`}
      </Text>
    </Screen>
  );
}
