/** Rows of the quedada lists in Juntos: an invite to answer, an upcoming quedada, a friend's open one. */
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useJoinJointSession, useRespondJointSession } from '@/data/queries';
import { formatDayLabel, formatDuration } from '@/domain/dates';
import type { ISODate, JointSession, UUID } from '@/domain/types';
import { firstName } from '@/features/social/friendModel';
import { errorMessage, logger } from '@/lib/logger';
import { Avatar, Button, Icon, Text, haptics, space, sportIcon, useTheme } from '@/ui';

import { isPendingInviteForMe, otherParticipants } from './jointModel';

const MAX_AVATARS = 3;

/** «mié 16, 19:00» (no time: just the day). */
export function whenLine(session: Pick<JointSession, 'date' | 'startTime'>, today: ISODate): string {
  return [formatDayLabel(session.date, today), session.startTime].filter(Boolean).join(', ');
}

export function openSession(id: UUID): void {
  router.push(`/joint/${encodeURIComponent(id)}`);
}

interface BodyProps {
  session: JointSession;
  second: string;
  right?: React.ReactNode;
  label: string;
}

function RowBody({ session, second, right, label }: BodyProps) {
  const { sport } = useTheme();
  return (
    <View style={styles.row}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={() => {
          haptics.tap();
          openSession(session.id);
        }}
        style={({ pressed }) => [styles.main, pressed && styles.pressed]}>
        <Icon name={sportIcon(session.sport)} size={22} color={sport(session.sport).base} />
        <View style={styles.text}>
          <Text variant="body" numberOfLines={2}>
            {session.title}
          </Text>
          <Text variant="caption" color="textMuted" numberOfLines={2}>
            {second}
          </Text>
        </View>
      </Pressable>
      {right}
    </View>
  );
}

function answerError(e: unknown): string {
  logger.warn('joint answer failed', e);
  return errorMessage(e, 'No se ha podido responder.');
}

/** Invite waiting for my answer: «No» and «Aceptar» at the right. */
export function InviteRow({ session, myId, today }: { session: JointSession; myId: UUID | null; today: ISODate }) {
  const respond = useRespondJointSession();
  const [pending, setPending] = useState<'accept' | 'decline' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const organizer = otherParticipants(session, myId).find((p) => p.userId === session.organizerId);
  const answer = async (accept: boolean) => {
    setPending(accept ? 'accept' : 'decline');
    setError(null);
    try {
      await respond.mutateAsync({ id: session.id, accept });
      if (accept) haptics.success();
    } catch (e) {
      setError(answerError(e));
    } finally {
      setPending(null);
    }
  };
  const second = [whenLine(session, today), organizer ? firstName(organizer.displayName) : null].filter(Boolean).join(' · ');
  return (
    <View>
      <RowBody
        session={session}
        second={second}
        label={`Invitación: ${session.title}, ${second}`}
        right={
          <View style={styles.actions}>
            <Button label="No" variant="secondary" size="sm" onPress={() => void answer(false)} loading={pending === 'decline'} disabled={pending !== null} />
            <Button label="Aceptar" size="sm" onPress={() => void answer(true)} loading={pending === 'accept'} disabled={pending !== null} />
          </View>
        }
      />
      {error ? (
        <Text variant="caption" color="danger" accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}

function Faces({ session, myId }: { session: JointSession; myId: UUID | null }) {
  const others = otherParticipants(session, myId).filter((p) => p.status !== 'declined');
  return (
    <View style={styles.faces}>
      {others.slice(0, MAX_AVATARS).map((p, i) => (
        <View key={p.userId} style={i === 0 ? undefined : styles.overlap}>
          <Avatar name={p.displayName} photo={p.avatarUrl} size={28} />
        </View>
      ))}
    </View>
  );
}

/** Upcoming quedada: sport glyph, title, day and time with who comes, faces at the right. */
export function UpcomingRow({ session, myId, today }: { session: JointSession; myId: UUID | null; today: ISODate }) {
  const others = otherParticipants(session, myId).filter((p) => p.status !== 'declined');
  const who = others.map((p) => firstName(p.displayName)).join(', ');
  const pendingMine = session.status === 'proposed' && !isPendingInviteForMe(session, myId);
  const second = [whenLine(session, today), who || 'Solo tú', pendingMine ? 'sin confirmar' : null].filter(Boolean).join(' · ');
  return <RowBody session={session} second={second} label={`${session.title}, ${second}`} right={<Faces session={session} myId={myId} />} />;
}

/** A friend's open quedada: «Me apunto» at the right. */
export function OpenRow({ session, today }: { session: JointSession; today: ISODate }) {
  const join = useJoinJointSession();
  const [error, setError] = useState<string | null>(null);
  const organizer = session.participants.find((p) => p.userId === session.organizerId);
  const second = [whenLine(session, today), formatDuration(session.durationMin), organizer ? firstName(organizer.displayName) : null]
    .filter(Boolean)
    .join(' · ');
  const onJoin = async () => {
    setError(null);
    try {
      await join.mutateAsync(session.id);
      haptics.success();
    } catch (e) {
      logger.warn('join open quedada failed', e);
      setError(errorMessage(e, 'No te has podido apuntar.'));
    }
  };
  return (
    <View>
      <RowBody
        session={session}
        second={second}
        label={`Quedada abierta: ${session.title}, ${second}`}
        right={<Button label="Me apunto" variant="secondary" size="sm" onPress={() => void onJoin()} loading={join.isPending} />}
      />
      {error ? (
        <Text variant="caption" color="danger" accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 56, paddingVertical: space.sm, paddingHorizontal: space.lg },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 44 },
  text: { flex: 1, gap: 1 },
  pressed: { opacity: 0.6 },
  actions: { flexDirection: 'row', gap: space.sm },
  faces: { flexDirection: 'row', paddingLeft: 8 },
  overlap: { marginLeft: -8 },
  error: { paddingHorizontal: space.lg, paddingBottom: space.sm },
});
