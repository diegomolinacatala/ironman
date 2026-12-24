import { Stack, router } from 'expo-router';
import { useState } from 'react';

import { todayISO } from '@/domain/dates';
import { askReason, tierPlural } from '@/domain/raceFit';
import { groupNearby, nearSubtitle, registrationLabel } from '@/features/races/nearModel';
import { useNearby } from '@/features/races/useNearby';
import { useProfileSave } from '@/features/settings/useProfileSave';
import { AnswerChips, QuestionCard } from '@/features/weekQuestions/QuestionCard';
import { useProfile } from '@/data/queries';
import { errorMessage } from '@/lib/logger';
import { Button, EmptyState, ErrorNotice, IconButton, List, ListRow, Loading, Screen, Section, Segmented, Text } from '@/ui';

const settings = () => router.push('/settings/races');

/** Carreras › Cerca de ti: the races of the athlete's cities and around that fit what they train, and one question at a time. */
export default function NearbyRacesScreen() {
  const profile = useProfile().data ?? null;
  const { cities, nearby, athlete, ask, isLoading, error, refetch } = useNearby(todayISO());
  const { save, saving, error: saveError } = useProfileSave();
  const [view, setView] = useState<'fit' | 'all'>('fit');
  const shown = view === 'fit' ? nearby.filter((n) => n.fit === 'fit') : nearby;
  const answer = (yes: boolean) => {
    if (!ask) return;
    void save({ racePrefs: { ...profile?.racePrefs, tiers: { ...profile?.racePrefs?.tiers, [ask]: yes } } });
  };

  return (
    <Screen inSheet>
      <Stack.Screen options={{ headerRight: () => <IconButton icon="settings" accessibilityLabel="Ciudades y distancias" onPress={settings} /> }} />
      {isLoading ? <Loading label="Cargando carreras" /> : null}
      {error ? <ErrorNotice message={errorMessage(error, 'No se han podido cargar las carreras.')} onRetry={refetch} /> : null}
      {!isLoading && !error && cities.length === 0 ? (
        <EmptyState title="Falta tu ciudad." action={<Button label="Añadir ciudad" onPress={settings} />} />
      ) : null}
      {!isLoading && !error && cities.length > 0 ? (
        <>
          {ask && athlete ? (
            <QuestionCard title={`¿Quieres avisos de ${tierPlural(ask)}?`} detail={askReason(ask, athlete.longest)}>
              <AnswerChips>
                <Button label="Sí" size="sm" disabled={saving} onPress={() => answer(true)} />
                <Button label="No" size="sm" variant="secondary" disabled={saving} onPress={() => answer(false)} />
              </AnswerChips>
            </QuestionCard>
          ) : null}
          {saveError ? <ErrorNotice message={saveError} /> : null}
          <Segmented
            accessibilityLabel="Qué carreras ver"
            options={[
              { value: 'fit', label: 'Para ti' },
              { value: 'all', label: 'Todas' },
            ]}
            value={view}
            onChange={setView}
          />
          {shown.length === 0 ? <EmptyState title="Ninguna por ahora." /> : null}
          {groupNearby(shown, cities).map((group) => (
            <Section key={group.key} title={group.title}>
              <List>
                {group.races.map((n) => (
                  <ListRow
                    key={n.race.id}
                    title={n.race.name}
                    subtitle={nearSubtitle(n)}
                    value={registrationLabel(n.race) ?? undefined}
                    onPress={() => router.push(`/races/near/${encodeURIComponent(n.race.id)}`)}
                  />
                ))}
              </List>
            </Section>
          ))}
          <Text variant="caption" color="textMuted">
            Datos: web oficial de cada carrera y Ayuntamiento de Madrid.
          </Text>
        </>
      ) : null}
    </Screen>
  );
}
