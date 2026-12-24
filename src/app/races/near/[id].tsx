import { router, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { StyleSheet, View } from 'react-native';

import { useNotifications, useRaceEvents, useRaces } from '@/data/queries';
import { todayISO } from '@/domain/dates';
import { optionsLabel } from '@/domain/raceFit';
import { isAdded, nearDay, noticeQuestion, registrationLabel } from '@/features/races/nearModel';
import { RaceNoticeAnswer } from '@/features/races/RaceNoticeAnswer';
import { useNearby } from '@/features/races/useNearby';
import { QuestionCard } from '@/features/weekQuestions/QuestionCard';
import { errorMessage, logger } from '@/lib/logger';
import { Button, EmptyState, ErrorNotice, List, ListRow, Loading, Screen, Text, space } from '@/ui';

const openWeb = (url: string) => {
  WebBrowser.openBrowserAsync(url).catch((error: unknown) => logger.warn('race page open failed', error));
};

/** A value that wraps instead of being cut: this is the only place that shows it whole. */
function Fact({ text }: { text: string }) {
  return (
    <Text variant="body" color="textMuted" style={styles.fact}>
      {text}
    </Text>
  );
}

/** One race: when, where, distances, registration and the way to sign up. Opened from the list and from its notice. */
export default function NearbyRaceScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const events = useRaceEvents();
  const mine = useRaces().data ?? [];
  const race = events.data?.find((r) => r.id === id);
  const near = useNearby(todayISO()).nearby.find((n) => n.race.id === id);
  // Its notice, while it asks something (or has just been answered).
  const notice = useNotifications().data?.find((n) => n.data.raceId === id && noticeQuestion(n) !== null);
  const question = notice ? noticeQuestion(notice) : null;

  if (!race) {
    return (
      <Screen inSheet>
        {events.isLoading ? <Loading label="Cargando la carrera" /> : null}
        {events.error ? <ErrorNotice message={errorMessage(events.error, 'No se ha podido cargar la carrera.')} onRetry={() => void events.refetch()} /> : null}
        {!events.isLoading && !events.error ? <EmptyState title="Esta carrera ya no está en la lista." action={<Button label="Ver otras" onPress={() => router.replace('/races/near')} />} /> : null}
      </Screen>
    );
  }

  const signUp = race.entry ?? race.web;
  const open = race.registration === 'open';
  return (
    <Screen
      inSheet
      title={race.name}
      footer={
        <View style={styles.footer}>
          {signUp ? <Button label={open ? 'Inscribirse' : 'Ver web'} size="lg" fullWidth onPress={() => openWeb(open ? signUp : (race.web ?? signUp))} /> : null}
          {near && !isAdded(race, mine) ? (
            <Button label="Añadir" size="lg" variant="secondary" fullWidth onPress={() => router.push(`/races/edit?near=${encodeURIComponent(race.id)}`)} />
          ) : null}
        </View>
      }>
      {notice && question ? (
        <QuestionCard title={question.answer === null ? question.text : question.answered}>
          {question.answer === null ? <RaceNoticeAnswer notification={notice} quiet /> : null}
        </QuestionCard>
      ) : null}
      <List>
        <ListRow title="Fecha" right={<Fact text={race.dateConfirmed ? nearDay(race) : `${nearDay(race)}, por confirmar`} />} />
        <ListRow title="Lugar" right={<Fact text={near && !near.inCity ? `${race.city}, a ${near.km} km` : race.city} />} />
        <ListRow title="Distancia" right={<Fact text={optionsLabel(race.options)} />} />
        <ListRow title="Inscripciones" right={<Fact text={registrationLabel(race) ?? 'Sin confirmar'} />} />
      </List>
      {isAdded(race, mine) ? (
        <Text variant="callout" color="textMuted">
          Ya está en tus carreras
        </Text>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  footer: { gap: space.sm },
  fact: { flexShrink: 1, maxWidth: '65%', textAlign: 'right' },
});
