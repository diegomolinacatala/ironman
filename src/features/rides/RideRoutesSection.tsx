import { router } from 'expo-router';
import { useMemo } from 'react';

import { rideLine, rideName, type RideFit } from '@/domain/rideRoutes';
import type { Workout } from '@/domain/types';
import { Button, EmptyState, ErrorNotice, List, ListRow, Loading, Section, Text } from '@/ui';

import { RideMap } from './RideMap';
import { VERDICT, rideData } from './rideText';
import { useRideProposals } from './useRideProposals';

/** Rides near the athlete for a bike session still ahead: the best one on the map and up to three to choose from. */
export function RideRoutesSection({ workout }: { workout: Workout }) {
  const { state, rides, from, usual, error, retry } = useRideProposals(workout);
  if (state === 'none') return null;
  return (
    <Section title="Rutas">
      {state === 'searching' ? <Loading label="Buscando rutas, la primera vez tarda un minuto" /> : null}
      {state === 'error' ? <ErrorNotice message={error ?? ''} onRetry={retry} /> : null}
      {state === 'no_place' ? <EmptyState title="Falta tu ciudad." action={<Button label="Añadir" variant="secondary" onPress={() => router.push('/settings/places')} />} /> : null}
      {state === 'ready' && rides.length === 0 ? <Text variant="body">{`Desde ${from} no hay ninguna ruta que dure lo que la sesión.`}</Text> : null}
      {state === 'ready' && rides.length > 0 ? <Rides rides={rides} from={from} usual={usual} workoutId={workout.id} /> : null}
    </Section>
  );
}

function Rides({ rides, from, usual, workoutId }: { rides: RideFit[]; from: string; usual: boolean; workoutId: string }) {
  const line = useMemo(() => rideLine(rides[0]), [rides]);
  return (
    <>
      {rides.every((r) => r.verdict === 'poor') ? <Text variant="body">{`Desde ${from} ninguna ruta encaja con la sesión. Estas son las que menos la cortan.`}</Text> : null}
      <RideMap fit={rides[0]} line={line} />
      <List>
        {rides.map((fit) => (
          <ListRow
            key={fit.track.id}
            title={rideName(fit)}
            subtitle={rideData(fit)}
            value={VERDICT[fit.verdict]}
            onPress={() => router.push({ pathname: '/workout/route', params: { id: workoutId, ride: fit.track.id } })}
          />
        ))}
      </List>
      <Text variant="caption" color="textMuted">
        {usual ? `Desde donde sueles salir en ${from}` : `Desde el centro de ${from}`}
      </Text>
    </>
  );
}
