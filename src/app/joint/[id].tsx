/**
 * Quedada: hero, who comes with their answer, my answer pinned at the bottom, messages like a chat.
 * Edit, repeat, my workout and cancel live in the header «…».
 */
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { useAuth } from '@/data/context';
import { useJointSession } from '@/data/queries';
import { todayISO } from '@/domain/dates';
import type { JointSession, UUID } from '@/domain/types';
import { showActionMenu, type MenuAction } from '@/features/social/confirm';
import { JointComments } from '@/features/together/JointComments';
import { JointHero } from '@/features/together/JointHero';
import { canRepeat, repeatPrefill } from '@/features/together/jointForm';
import { isOrganizer, myParticipant } from '@/features/together/jointModel';
import { openJointNew, openWorkout, returnToTogether } from '@/features/together/navigation';
import { ParticipantsRow } from '@/features/together/ParticipantsRow';
import { useJointActions, type JointActions } from '@/features/together/useJointActions';
import { errorMessage } from '@/lib/logger';
import { Button, EmptyState, ErrorNotice, IconButton, Screen, Section, SkeletonBlocks, space } from '@/ui';

function menuActions(session: JointSession, myId: UUID | null, today: string, actions: JointActions): MenuAction[] {
  const me = myParticipant(session, myId);
  const organizer = isOrganizer(session, myId);
  const active = session.status !== 'cancelled';
  const items: MenuAction[] = [];
  if (me?.workoutId) items.push({ label: 'Ver mi entreno', onSelect: () => openWorkout(me.workoutId as UUID) });
  if (organizer && active && session.date >= today) {
    items.push({ label: 'Cambiar', onSelect: () => router.push({ pathname: '/joint/new', params: { edit: session.id } }) });
  }
  // Opens the new-quedada form prefilled a week later: the athlete reviews it and sends it.
  if (canRepeat(session, myId)) items.push({ label: 'Repetir la semana que viene', onSelect: () => openJointNew(repeatPrefill(session, myId, today)) });
  // Accepted and then something came up: out of my plan and the organizer is told (`respond_joint_session`).
  if (!organizer && active && me?.status === 'accepted' && session.date >= today) {
    items.push({ label: 'Ya no puedo ir', destructive: true, onSelect: () => void actions.respond(false) });
  }
  if (organizer && active) items.push({ label: 'Cancelar quedada', destructive: true, onSelect: () => void actions.cancel() });
  return items;
}

function AnswerBar({ session, myId, today, actions }: { session: JointSession; myId: UUID | null; today: string; actions: JointActions }) {
  const me = myParticipant(session, myId);
  const organizer = isOrganizer(session, myId);
  const active = session.status !== 'cancelled';
  const invited = active && session.date >= today && !organizer && me?.status === 'invited';
  const canJoin = active && session.date >= today && session.isOpen === true && !organizer && (!me || me.status === 'declined');
  if (!invited && !canJoin && !actions.error) return null;
  return (
    <View style={styles.bar}>
      {actions.error ? <ErrorNotice message={actions.error} /> : null}
      {canJoin ? <Button label="Me apunto" size="lg" fullWidth onPress={() => void actions.join()} loading={actions.busy === 'join'} /> : null}
      {invited ? (
        <View style={styles.row}>
          <Button label="No" variant="secondary" size="lg" onPress={() => void actions.respond(false)} loading={actions.busy === 'decline'} disabled={actions.busy !== null} style={styles.flex} />
          <Button label="Aceptar" size="lg" onPress={() => void actions.respond(true)} loading={actions.busy === 'accept'} disabled={actions.busy !== null} style={styles.flex} />
        </View>
      ) : null}
    </View>
  );
}

function Detail({ session, myId, today }: { session: JointSession; myId: UUID | null; today: string }) {
  const actions = useJointActions(session);
  const items = menuActions(session, myId, today, actions);
  return (
    <Screen inSheet footer={<AnswerBar session={session} myId={myId} today={today} actions={actions} />}>
      <Stack.Screen
        options={{
          title: '',
          headerRight:
            items.length > 0
              ? () => <IconButton icon="more" accessibilityLabel="Opciones de la quedada" onPress={() => showActionMenu(session.title, items)} />
              : undefined,
        }}
      />
      <JointHero session={session} today={today} />
      <Section title="Participantes">
        <ParticipantsRow participants={session.participants} organizerId={session.organizerId} myId={myId} />
      </Section>
      {myParticipant(session, myId) ? (
        <JointComments
          sessionId={session.id}
          myId={myId}
          canWrite={session.status !== 'cancelled' && myParticipant(session, myId)?.status !== 'declined'}
        />
      ) : null}
    </Screen>
  );
}

export default function JointSessionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session: auth } = useAuth();
  const myId = auth?.userId ?? null;
  const query = useJointSession(id);
  const session = query.data ?? null;
  const today = todayISO();

  if (query.isLoading) {
    return (
      <Screen inSheet>
        <SkeletonBlocks label="Cargando quedada" shape="detail" />
      </Screen>
    );
  }
  if (query.error || !session) {
    return (
      <Screen inSheet>
        <Stack.Screen options={{ title: 'Quedada' }} />
        {query.error ? (
          <ErrorNotice message={errorMessage(query.error, 'No se ha podido cargar la quedada.')} onRetry={() => void query.refetch()} />
        ) : (
          <EmptyState title="Quedada no encontrada" action={<Button label="Volver a Juntos" onPress={returnToTogether} />} />
        )}
      </Screen>
    );
  }
  return <Detail session={session} myId={myId} today={today} />;
}

const styles = StyleSheet.create({
  bar: { gap: space.sm },
  row: { flexDirection: 'row', gap: space.sm },
  flex: { flex: 1 },
});
