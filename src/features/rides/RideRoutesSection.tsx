import { router } from 'expo-router';
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { rideLine, type RideFit } from '@/domain/rideRoutes';
import type { Workout } from '@/domain/types';
import { Button, EmptyState, ErrorNotice, List, ListRow, Loading, Section, Stack, Text } from '@/ui';

import { RideCredit } from './RideCredit';
import { RideMap } from './RideMap';
import { VERDICT, rideData, rideTitles } from './rideText';
import { useUsualStart } from './usualStart';
import { useRideProposals } from './useRideProposals';

/** Rides near the athlete for a bike session still ahead: the best one on the map and up to three to choose from. */
export function RideRoutesSection({ workout }: { workout: Workout }) {
  const { state, rides, from, usual, habit, error, retry } = useRideProposals(workout);
  if (state === 'none') return null;
  return (
    <Section title="Rutas">
      {state === 'searching' ? <Loading label="Buscando rutas. Puede tardar un minuto." /> : null}
      {state === 'error' ? <ErrorNotice message={error ?? ''} onRetry={retry ?? undefined} /> : null}
      {state === 'no_place' ? <EmptyState title="Falta tu ciudad." action={<Button label="Añadir" variant="secondary" onPress={() => router.push('/settings/places')} />} /> : null}
      {state === 'ready' && rides.length === 0 ? <Text variant="body">{`Desde ${from} no hay ninguna ruta que dure lo que la sesión.`}</Text> : null}
      {state === 'ready' && rides.length > 0 ? <Rides rides={rides} from={from} workoutId={workout.id} /> : null}
      {state === 'ready' ? <Start from={from} usual={usual} habit={habit} /> : null}
    </Section>
  );
}

function Rides({ rides, from, workoutId }: { rides: RideFit[]; from: string; workoutId: string }) {
  const titles = useMemo(() => rideTitles(rides), [rides]);
  const line = useMemo(() => rideLine(rides[0]), [rides]);
  return (
    <>
      {rides.every((r) => r.verdict === 'poor') ? <Text variant="body">{`Desde ${from} ninguna ruta encaja con la sesión. Estas son las que más se acercan.`}</Text> : null}
      <RideMap fit={rides[0]} line={line} label={`Mapa de la ruta ${titles[0]}, la primera de la lista`} />
      <List>
        {rides.map((fit, i) => (
          <ListRow
            key={fit.track.id}
            title={titles[i]}
            subtitle={rideData(fit)}
            value={VERDICT[fit.verdict]}
            wrap
            onPress={() => router.push({ pathname: '/workout/route', params: { id: workoutId, ride: fit.track.id } })}
          />
        ))}
      </List>
    </>
  );
}

/** Where they start and, when the recorded rides say so, the choice between the centre and the usual place. */
function Start({ from, usual, habit }: { from: string; usual: boolean; habit: boolean }) {
  const [, choose] = useUsualStart();
  return (
    <Stack gap="xs">
      <Text variant="caption" color="textMuted">
        {usual ? `Desde tu zona habitual en ${from}.` : `Desde el centro de ${from}.`}
      </Text>
      {habit ? (
        <View style={styles.choice}>
          <Button label={usual ? 'Salir desde el centro' : 'Salir desde donde sueles'} size="sm" variant="secondary" onPress={() => choose(!usual)} />
        </View>
      ) : null}
      <RideCredit />
    </Stack>
  );
}

const styles = StyleSheet.create({ choice: { alignSelf: 'flex-start', paddingVertical: 4 } });
