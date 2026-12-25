/** One of the rides proposed for a bike session: map, height, where each effort falls and the GPX. */
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';

import { useWorkout } from '@/data/queries';
import { rideGpx, rideLine, type RideFit, type RideSession } from '@/domain/rideRoutes';
import type { Workout } from '@/domain/types';
import { RideCredit } from '@/features/rides/RideCredit';
import { RideMap } from '@/features/rides/RideMap';
import { RideProfile } from '@/features/rides/RideProfile';
import { effortName, effortRows, rideData, rideReason, rideStops, rideTitles } from '@/features/rides/rideText';
import { shareGpx } from '@/features/rides/shareGpx';
import { useRideProposals } from '@/features/rides/useRideProposals';
import { showNotice } from '@/features/social/confirm';
import { errorMessage, logger } from '@/lib/logger';
import { Button, EmptyState, ErrorNotice, InfoButton, List, ListRow, Loading, Row, Screen, Section, Stack as Column, Text } from '@/ui';

export default function RideRouteScreen() {
  const { id, ride } = useLocalSearchParams<{ id?: string; ride?: string }>();
  const workout = useWorkout(id);
  if (workout.data) return <Proposed workout={workout.data} ride={ride} />;
  return (
    <Screen inSheet>
      {workout.isLoading ? <Loading /> : null}
      {workout.error ? <ErrorNotice message={errorMessage(workout.error)} onRetry={() => void workout.refetch()} /> : null}
      {!workout.isLoading && !workout.error ? <EmptyState title="Entreno no encontrado" action={<Back />} /> : null}
    </Screen>
  );
}

const Back = () => <Button label="Volver" variant="secondary" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />;

function Proposed({ workout, ride }: { workout: Workout; ride: string | undefined }) {
  const { state, rides, session, error, retry } = useRideProposals(workout);
  const index = rides.findIndex((r) => r.track.id === ride);
  if (index >= 0 && session) return <Ride fit={rides[index]} session={session} name={rideTitles(rides)[index]} />;
  return (
    <Screen inSheet>
      {state === 'searching' ? <Loading label="Buscando rutas. Puede tardar un minuto." /> : null}
      {state === 'error' ? <ErrorNotice message={error ?? ''} onRetry={retry ?? undefined} /> : null}
      {state !== 'searching' && state !== 'error' ? <EmptyState title="Esta ruta ya no se propone." action={<Back />} /> : null}
    </Screen>
  );
}

function Ride({ fit, session, name }: { fit: RideFit; session: RideSession; name: string }) {
  const line = useMemo(() => rideLine(fit), [fit]);
  const rows = effortRows(fit, session);
  const share = async () => {
    try {
      await shareGpx(`Ruta ${name}`, rideGpx(fit, `RoadTo: ${name}`, session.efforts.map((_, i) => effortName(session, i))));
    } catch (error) {
      logger.warn('rides: could not share the GPX', error);
      showNotice('No se ha podido compartir', 'Prueba otra vez.');
    }
  };
  return (
    <Screen inSheet footer={<Button label="Compartir GPX" size="lg" fullWidth onPress={() => void share()} />}>
      <Stack.Screen options={{ title: '' }} />
      <Column gap="md">
        <Text variant="display" accessibilityRole="header">
          {name}
        </Text>
        <Text variant="callout" color="textMuted">
          {rideData(fit)}
        </Text>
        <Text variant="body">{rideReason(fit, session)}</Text>
      </Column>
      <RideMap fit={fit} line={line} label={`Mapa de la ruta ${name}`} />
      <Section title="Perfil">
        <RideProfile fit={fit} line={line} session={session} />
      </Section>
      {rows.length > 0 ? (
        <Section title={rows.length === 1 ? undefined : session.climbs ? 'Subidas' : 'Series'}>
          <List>
            {rows.map((row) => (
              <ListRow key={row.title} {...row} wrap />
            ))}
          </List>
        </Section>
      ) : null}
      <Column gap="sm">
        <Text variant="body">{rideStops(fit)}</Text>
        <Row gap="xs">
          <Text variant="caption" color="textMuted">
            GPX
          </Text>
          <InfoButton term="gpx" />
        </Row>
        <RideCredit />
      </Column>
    </Screen>
  );
}
