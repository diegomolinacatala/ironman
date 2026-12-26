import { router } from 'expo-router';
import { useMemo } from 'react';

import { useProfile, useRaces, useWorkouts } from '@/data/queries';
import { todayISO } from '@/domain/dates';
import { nextRace, phaseFor } from '@/domain/periodization';
import { NextRace } from '@/features/races/NextRace';
import { RacePlanSection } from '@/features/races/RacePlanSection';
import { RaceRow } from '@/features/races/RaceRow';
import { mindsetDue, mindsetHref } from '@/features/races/mindsetModel';
import { splitRaces } from '@/features/races/raceModel';
import { predictedFinish, racePlanView, recentRidesRange, ridePoints } from '@/features/races/racePlanModel';
import { useNearby } from '@/features/races/useNearby';
import { useFitnessMinutes } from '@/features/week/useFitnessMinutes';
import { errorMessage } from '@/lib/logger';
import { Button, EmptyState, ErrorNotice, List, ListRow, Loading, Screen, Section } from '@/ui';

/** Carreras: the next one big, the day plan of the A race, the other races as rows. */
export default function RacesScreen() {
  const races = useRaces();
  const profile = useProfile().data ?? null;
  const today = todayISO();
  const fitness = useFitnessMinutes(today);
  const ridesRange = useMemo(() => recentRidesRange(today), [today]);
  // Without FTP the bike prediction comes from these rides (speed at a race-like heart rate).
  const recentWorkouts = useWorkouts(ridesRange).data;
  const all = races.data ?? [];
  const { upcoming, past } = splitRaces(all, today);
  const next = nextRace(all, today);
  const phase = all.length > 0 ? phaseFor(today, all, { level: profile?.level, recentWeeklyMinutes: fitness }).phase : null;
  const planView = racePlanView({
    races: upcoming,
    today,
    thresholds: profile?.thresholds,
    level: profile?.level,
    recentRides: ridePoints(recentWorkouts),
  });
  const near = useNearby(today);
  const fitting = near.nearby.filter((n) => n.fit === 'fit').length;
  const add = () => router.push('/races/edit');
  const edit = (id: string) => router.push(`/races/edit?id=${encodeURIComponent(id)}`);
  const others = upcoming.filter((race) => race.id !== next?.id);

  return (
    <Screen
      inSheet
      onRefresh={() => void races.refetch()}
      refreshing={races.isRefetching}
      footer={<Button label="Añadir carrera" size="lg" fullWidth onPress={add} />}>
      {races.isLoading ? <Loading label="Cargando carreras…" /> : null}
      {races.error ? (
        <ErrorNotice message={errorMessage(races.error, 'No se han podido cargar tus carreras.')} onRetry={() => void races.refetch()} />
      ) : null}
      {!races.isLoading && !races.error && upcoming.length === 0 ? <EmptyState title="Sin carreras a la vista." /> : null}

      {near.cities.length === 0 || near.nearby.length > 0 ? (
        <List>
          <ListRow title="Cerca de ti" value={fitting > 0 ? `${fitting}` : undefined} onPress={() => router.push('/races/near')} />
        </List>
      ) : null}
      {next ? (
        <NextRace race={next} today={today} phase={phase} predicted={predictedFinish(next, profile, recentWorkouts)} onPress={() => edit(next.id)} />
      ) : null}
      {next && mindsetDue(next, today) ? (
        <Button label="Preparar la cabeza" variant="secondary" fullWidth onPress={() => router.push(mindsetHref(next))} />
      ) : null}
      {planView ? <RacePlanSection view={planView} /> : null}
      {others.length > 0 ? (
        <Section title="Próximas">
          <List inset={56}>
            {others.map((race) => (
              <RaceRow key={race.id} race={race} today={today} onPress={() => edit(race.id)} />
            ))}
          </List>
        </Section>
      ) : null}
      {past.length > 0 ? (
        <Section title="Pasadas">
          <List inset={56}>
            {past.map((race) => (
              <RaceRow key={race.id} race={race} today={today} past onPress={() => edit(race.id)} />
            ))}
          </List>
        </Section>
      ) : null}
    </Screen>
  );
}
