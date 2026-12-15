import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { formatDayLabel, formatTime, todayISO } from '@/domain/dates';
import type { LifeEvent } from '@/domain/types';
import { Button, Text, space } from '@/ui';

import { closeModal } from '@/features/workouts/ModalClose';

import { useReplanForEvent } from './useReplanForEvent';

function eventWhen(e: LifeEvent): string {
  const today = todayISO();
  const start = formatDayLabel(e.startDate, today);
  if (e.endDate && e.endDate !== e.startDate) return `${start} – ${formatDayLabel(e.endDate, today)}`;
  const time = formatTime(e.startTime);
  return time ? `${start} · ${time}` : start;
}

/** After saving: what was saved, then «Reorganizar» (rules), the coach, or nothing. */
export function ReplanPanel({ event }: { event: LifeEvent }) {
  const replan = useReplanForEvent(event);
  return (
    <View style={styles.root}>
      <View style={styles.saved}>
        <Text variant="title">{event.title}</Text>
        <Text variant="callout" color="textMuted">
          {eventWhen(event)}
        </Text>
      </View>
      {replan.message ? <Text variant="callout">{replan.message}</Text> : null}
      <Button label="Reorganizar semana" size="lg" fullWidth onPress={() => void replan.run()} loading={replan.busy} disabled={!replan.ready} />
      <Button
        label="Hablarlo con el coach"
        variant="secondary"
        size="lg"
        fullWidth
        onPress={() => router.replace(`/coach?mode=replan&lifeEventId=${event.id}`)}
      />
      <Button label="Ahora no" variant="ghost" fullWidth onPress={closeModal} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: space.md },
  saved: { gap: space.xxs, marginBottom: space.md },
});
