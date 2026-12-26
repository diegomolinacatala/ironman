import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useEndSharedStreak, useProposeSharedStreak, useRespondSharedStreak, useSharedStreaks } from '@/data/queries';
import type { SharedStreak, StreakWeek, UUID } from '@/domain/types';
import { errorMessage, logger } from '@/lib/logger';
import { Button, List, ListRow, Metric, Section, Sheet, Text, space } from '@/ui';

import { confirmAction, showNotice } from './confirm';
import { streakWeeksText } from './streakModel';

const WEEK_LABEL: Record<StreakWeek, string> = { done: 'Cumplida', open: 'Pendiente', paused: 'En pausa' };

/** «Vuestra racha» at the top of a friend: start it, answer it, or how it goes. What the other will see is said before accepting. */
export function SharedStreakSection({ friendId, friendName }: { friendId: UUID; friendName: string }) {
  const streaks = useSharedStreaks();
  const propose = useProposeSharedStreak();
  const respond = useRespondSharedStreak();
  const end = useEndSharedStreak();
  const [asking, setAsking] = useState(false);
  // Not on a server without the migration, nor before knowing whether there is one.
  if (!streaks.data) return null;
  const streak = streaks.data.find((s) => s.friendId === friendId) ?? null;

  const failed = (error: unknown) => {
    logger.warn('shared streak failed', error);
    showNotice('No se ha podido guardar', errorMessage(error));
  };
  const accept = () => {
    const options = { onSuccess: () => setAsking(false), onError: failed };
    if (streak) respond.mutate({ id: streak.id, accept: true }, options);
    else propose.mutate(friendId, options);
  };
  const leave = async (s: SharedStreak) => {
    const ok = await confirmAction({
      title: `¿Dejar la racha con ${friendName}?`,
      message: 'Se borra para los dos.',
      confirmLabel: 'Dejarla',
      destructive: true,
    });
    if (ok) end.mutate(s.id, { onError: failed });
  };

  return (
    <Section
      title="Vuestra racha"
      action={streak?.status === 'active' ? { label: 'Dejar', onPress: () => void leave(streak) } : undefined}>
      {streak?.status === 'active' ? (
        <>
          <Metric value={streak.weeks} label={streak.weeks === 1 ? 'semana seguida' : 'semanas seguidas'} />
          <List>
            <ListRow title="Tu semana" value={WEEK_LABEL[streak.mine]} />
            <ListRow title={`La de ${friendName}`} value={WEEK_LABEL[streak.theirs]} />
          </List>
          {streak.mine === 'paused' || streak.theirs === 'paused' ? (
            <Text variant="caption" color="textMuted">
              {`En pausa: ${streakWeeksText(streak.weeks) ?? 'la racha'} no se pierde.`}
            </Text>
          ) : null}
        </>
      ) : null}
      {streak?.status === 'asked' ? (
        <List>
          <ListRow title={`Esperando a ${friendName}`} right={<Button label="Cancelar" size="sm" variant="ghost" loading={end.isPending} onPress={() => end.mutate(streak.id, { onError: failed })} />} />
        </List>
      ) : null}
      {!streak || streak.status === 'invited' ? (
        <View style={styles.buttons}>
          <Button label={streak ? 'Responder' : 'Empezar una racha'} variant="secondary" onPress={() => setAsking(true)} />
        </View>
      ) : null}
      <Sheet
        visible={asking}
        onClose={() => setAsking(false)}
        title={`Racha con ${friendName}`}
        footer={
          <View style={styles.footer}>
            <Button label={streak ? 'Aceptar' : `Invitar a ${friendName}`} size="lg" fullWidth loading={propose.isPending || respond.isPending} onPress={accept} />
            {streak ? (
              <Button
                label="No, gracias"
                variant="ghost"
                fullWidth
                onPress={() => respond.mutate({ id: streak.id, accept: false }, { onSuccess: () => setAsking(false), onError: failed })}
              />
            ) : null}
          </View>
        }>
        <Text variant="body">Suma una semana cuando los dos cumplís vuestro plan. Si uno falla, vuelve a cero para los dos.</Text>
        <Text variant="body">
          {`Con una lesión o enfermedad anotada se congela y ${friendName} recibe un aviso de que está en pausa. No le decimos el motivo, aunque puede imaginarlo.`}
        </Text>
        <Text variant="body">{`${friendName} verá si tu semana está cumplida, pendiente o en pausa. Puedes dejarla cuando quieras.`}</Text>
      </Sheet>
    </Section>
  );
}

const styles = StyleSheet.create({
  buttons: { alignItems: 'flex-start' },
  footer: { gap: space.sm },
});
