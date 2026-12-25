import { useQuery } from '@tanstack/react-query';
import { Redirect, router } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { useAuth, useRepository } from '@/data/context';
import { SAVE_TIMEOUT_MS, withTimeout } from '@/data/offline/offlineSync';
import { useGymLive, useJoinGymLive, useLeaveGymLive, useWorkouts } from '@/data/queries';
import { formatDuration } from '@/domain/dates';
import { exerciseById } from '@/domain/gym/catalogue';
import type { LiveBeat, LiveMember, LiveSession } from '@/domain/gym/live';
import { isShared, type JointPlan, type MemberId } from '@/domain/gym/pair';
import { coveredBy, planMinutes } from '@/domain/gym/session';
import { connectedPhones } from '@/domain/gym/sync';
import type { UUID } from '@/domain/types';
import { readExplained } from '@/features/gym/session/memory';
import { SwitchRow } from '@/features/settings/SwitchRow';
import { joinNames } from '@/features/social/feedText';
import { firstName } from '@/features/social/friendModel';
import { confirmAsync } from '@/features/workouts/confirm';
import { errorMessage, logger } from '@/lib/logger';
import { useToday } from '@/lib/useToday';
import { Avatar, Button, EmptyState, ErrorNotice, Icon, List, ListRow, Loading, Screen, Section, Text, haptics, space, useTheme, type IconName } from '@/ui';

import { hasPhone, isCalm, planFor, readSetup, setupOf, startLive, type LiveSetup } from './liveModel';
import { BEAT_MS } from './liveSync';
import { SharedNote } from './NewLive';
import { useUnfinishedLive } from './rejoin';
import { useMyPart } from './useMyPart';

const toHub = () => (router.canGoBack() ? router.back() : router.replace('/gym'));

function Over({ title }: { title: string }) {
  return (
    <Screen inSheet>
      <EmptyState title={title} action={<Button label="Volver" variant="secondary" onPress={toHub} />} />
    </Screen>
  );
}

/** `/gym/live/<id>`: answering the invitation, who is there and with which phone, and the start for everybody. */
export function WaitingRoom({ id }: { id: UUID }) {
  const me = useAuth().session?.userId ?? '';
  const query = useGymLive(id);
  const live = query.data;
  // Whatever the server says, or without coverage: what was done on this phone is still to save.
  const unfinished = useUnfinishedLive();
  if (unfinished?.id === id && live?.status !== 'lobby') return <Redirect href={`/gym/session?live=${id}`} />;
  if (!live) {
    if (live === null) return <Over title="Esta sesión ya no está." />;
    return (
      <Screen inSheet>
        {query.error ? <ErrorNotice message={errorMessage(query.error)} onRetry={() => void query.refetch()} /> : <Loading label="Cargando" />}
      </Screen>
    );
  }
  const mine = live.members.find((m) => m.userId === me);
  if (live.status === 'cancelled') return <Over title="Se ha cancelado." />;
  if (live.status === 'done' || mine?.finishedAt) return <Over title="Esta sesión ha terminado." />;
  if (mine?.status !== 'joined') return live.status === 'live' ? <Over title="Ya han empezado." /> : <Invitation live={live} me={me} />;
  return <Inside live={live} me={me} onChanged={() => query.refetch()} />;
}

// --- Invited -------------------------------------------------------------------------------------

function Invitation({ live, me }: { live: LiveSession; me: UUID }) {
  const athlete = useMyPart(me);
  const join = useJoinGymLive();
  const decline = useLeaveGymLive();
  const today = useToday();
  const day = useWorkouts({ from: today, to: today });
  const { restriction } = athlete;
  const error = join.error ?? decline.error;
  const host = live.members.find((m) => m.userId === live.hostId);
  // The session of today that this one is; with two of them, nobody knows which.
  const planned = (day.data ?? []).filter((w) => w.status === 'planned' && (w.sport === 'strength' || w.sport === 'mobility'));
  const workoutId = planned.length === 1 ? planned[0]!.id : null;
  const accept = () => join.mutate({ id: live.id, card: athlete.part(athlete.input, live.sameRoom).card, workoutId }, { onSuccess: () => haptics.success(), onError: () => haptics.warning() });
  return (
    <Screen
      inSheet
      footer={
        <View style={styles.footer}>
          {error ? <ErrorNotice message={errorMessage(error)} /> : null}
          {restriction?.noTraining ? null : <SharedNote who="Quien entrene contigo" />}
          <View style={styles.answers}>
            <Button label="No" variant="secondary" size="lg" style={styles.answer} loading={decline.isPending} disabled={join.isPending} onPress={() => decline.mutate(live.id, { onSuccess: toHub })} />
            {restriction?.noTraining ? null : (
              <Button label="Aceptar" size="lg" style={styles.answer} loading={join.isPending} disabled={decline.isPending || athlete.isLoading || athlete.incomplete || day.isLoading} onPress={accept} />
            )}
          </View>
        </View>
      }>
      <Text variant="title" accessibilityRole="header">
        {`${firstName(host?.displayName ?? 'Alguien')} te invita a entrenar${live.sameRoom ? '' : ', cada uno en su sitio'}`}
      </Text>
      {restriction ? <Text variant="callout">{restriction.note}</Text> : null}
      {athlete.incomplete && !athlete.isLoading ? <ErrorNotice message="No se han podido cargar todos tus datos." onRetry={athlete.retry} /> : null}
      <People live={{ ...live, members: live.members.filter((m) => m.userId !== me) }} me={me} beat={undefined} />
    </Screen>
  );
}

// --- Inside --------------------------------------------------------------------------------------

/** «I am here» while the room is on screen, and who else is. In the background it stops by itself. */
function useBeat(id: UUID, me: UUID, phone: boolean): LiveBeat | undefined {
  const repo = useRepository();
  return useQuery({ queryKey: ['gym', 'beat', id, me, phone], queryFn: () => repo.beatLive(id, phone), refetchInterval: BEAT_MS, staleTime: 0, gcTime: 0, placeholderData: (last: LiveBeat | undefined) => last }).data;
}

function Inside({ live, me, onChanged }: { live: LiveSession; me: UUID; onChanged: () => Promise<unknown> }) {
  const isHost = live.hostId === me;
  const [wanted, setPhone] = useState(true);
  // Each one in their own place, there is no other phone to look at.
  const canChoose = !isHost && live.sameRoom;
  const phone = wanted || !canChoose;
  const beat = useBeat(live.id, me, phone);
  const leave = useLeaveGymLive();
  const started = live.status === 'live';
  if (started && phone) return <Redirect href={`/gym/session?live=${live.id}`} />;

  const host = firstName(live.members.find((m) => m.userId === live.hostId)?.displayName ?? '');
  const onLeave = async () => {
    if (isHost && !(await confirmAsync({ title: '¿Cancelar la sesión?', confirmLabel: 'Cancelar sesión', cancelLabel: 'Volver', destructive: true }))) return;
    leave.mutate(live.id, { onSuccess: toHub });
  };
  const out = (
    <>
      {leave.error ? <ErrorNotice message={errorMessage(leave.error)} /> : null}
      <Button label={isHost ? 'Cancelar sesión' : 'Salir'} variant="ghost" fullWidth loading={leave.isPending} onPress={() => void onLeave()} />
    </>
  );
  if (isHost) return <HostRoom live={live} me={me} beat={beat} onChanged={onChanged} out={out} />;
  return (
    <Screen
      inSheet
      footer={
        <View style={styles.footer}>
          <Text variant="callout" color="textMuted" align="center" accessibilityLiveRegion="polite">
            {started ? `Ya habéis empezado, en el móvil de ${host}.` : `Esperando a que ${host} empiece.`}
          </Text>
          {out}
        </View>
      }>
      <People live={live} me={me} beat={beat} />
      {canChoose ? (
        <List>
          <SwitchRow title="Usar también este móvil" value={wanted} onChange={setPhone} />
        </List>
      ) : null}
    </Screen>
  );
}

function HostRoom({ live, me, beat, onChanged, out }: { live: LiveSession; me: UUID; beat: LiveBeat | undefined; onChanged: () => Promise<unknown>; out: ReactNode }) {
  const repo = useRepository();
  const athlete = useMyPart(me);
  const [saved, setSaved] = useState<LiveSetup | null | undefined>(undefined);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    void readSetup(live.id).then((setup) => {
      if (alive) setSaved(setup);
    });
    return () => {
      alive = false;
    };
  }, [live.id]);

  // Made on another phone: the athlete's usual table, without guests.
  const setup = saved === undefined || (saved === null && athlete.isLoading) ? null : (saved ?? setupOf(athlete.part(athlete.input, live.sameRoom).member, athlete.input, [], live.sameRoom));
  const { plan, members } = setup ? planFor(live, setup) : { plan: null, members: [] };
  const start = async () => {
    if (!setup) return;
    setStarting(true);
    setError(null);
    try {
      await withTimeout(readExplained(me).then((known) => startLive(repo, live.id, me, setup, known)), SAVE_TIMEOUT_MS);
      haptics.success();
      await onChanged();
    } catch (e) {
      logger.warn('gym live: not started', e);
      haptics.warning();
      setError(errorMessage(e));
    } finally {
      setStarting(false);
    }
  };
  const together = members.length > 1;
  const { restriction } = athlete;
  const minutes = plan && planMinutes({ plan, exercise: exerciseById }, phonesOf(plan, connectedPhones(plan, beat?.members ?? [], me, beat?.now ?? 0)), { calm: isCalm(members) });
  // Whoever has not answered by then cannot come in any more.
  const waiting = live.members.some((m) => m.status === 'invited');
  return (
    <Screen
      inSheet
      footer={
        <View style={styles.footer}>
          {error ? <ErrorNotice message={error} /> : null}
          <Button label={together && waiting ? 'Empezar sin esperar' : 'Empezar'} size="lg" fullWidth loading={starting} disabled={!together || plan?.slots.length === 0 || restriction?.noTraining} onPress={() => void start()} />
          {out}
        </View>
      }>
      {restriction ? <Text variant="callout">{restriction.note}</Text> : null}
      <People live={live} me={me} beat={beat} guests={setup?.guests} />
      {plan && minutes && setup && together ? <Preview plan={plan} minutes={minutes} nameOf={(id) => nameOf(live, setup, me, id)} /> : null}
    </Screen>
  );
}

const phonesOf = (plan: JointPlan, phones: MemberId[]) => phones.map((phone) => coveredBy(plan, { phones, out: [] }, phone));

const nameOf = (live: LiveSession, setup: LiveSetup, me: MemberId, id: MemberId): string => {
  if (id === me) return 'Tú';
  const member = live.members.find((m) => m.userId === id);
  return member ? firstName(member.displayName) : (setup.guests.find((g) => g.id === id)?.name ?? '');
};

/** How much is done together, and what each one does when it is not. */
function Preview({ plan, minutes, nameOf: name }: { plan: JointPlan; minutes: number; nameOf: (id: MemberId) => string }) {
  if (plan.slots.length === 0) return <EmptyState title="No hay ejercicios que podáis hacer todos aquí." />;
  const apart = plan.slots.filter((slot) => !isShared(slot));
  const shared = plan.slots.length - apart.length;
  return (
    <Section title="La tabla">
      <Text variant="callout" color="textMuted">
        {[formatDuration(minutes), `${shared} ${shared === 1 ? 'ejercicio igual' : 'ejercicios iguales'}`, apart.length > 0 ? `${apart.length} ${apart.length === 1 ? 'distinto' : 'distintos'}` : ''].filter(Boolean).join(' · ')}
      </Text>
      {apart.length > 0 ? (
        <List>
          {apart.map((slot) => {
            const who = new Map<string, string[]>();
            for (const id of plan.members) {
              const exercise = exerciseById(slot.items[id]?.exerciseId ?? '');
              if (exercise) who.set(exercise.name, [...(who.get(exercise.name) ?? []), name(id)]);
            }
            const lines = [...who].map(([exercise, names]) => `${joinNames(names)}: ${exercise}`);
            return (
              <View key={slot.id} style={styles.apart} accessible accessibilityLabel={lines.join('. ')}>
                {lines.map((line) => (
                  <Text key={line} variant="callout">
                    {line}
                  </Text>
                ))}
              </View>
            );
          })}
        </List>
      ) : null}
    </Section>
  );
}

// --- People --------------------------------------------------------------------------------------

interface PeopleProps {
  live: LiveSession;
  me: UUID;
  beat: LiveBeat | undefined;
  guests?: LiveSetup['guests'];
}

/** Everybody and, once in, whether they follow it on their own phone or look at the host's. */
function People({ live, me, beat, guests = [] }: PeopleProps) {
  const { colors } = useTheme();
  const host = firstName(live.members.find((m) => m.userId === live.hostId)?.displayName ?? '');
  const looksAt = live.hostId === me ? 'Mira el tuyo' : `Mira el de ${host}`;
  const placeOf = (m: LiveMember): [IconName, string] => {
    if (m.status === 'invited') return ['clock', 'Sin responder'];
    if (m.status !== 'joined') return ['close', m.status === 'declined' ? 'No puede' : 'Se ha ido'];
    if (hasPhone(beat, m)) return ['phone', m.userId === me ? 'Con este móvil' : 'Con su móvil'];
    // The host always has a phone: without a beat it is only out of reach, like whoever trains somewhere else.
    return live.sameRoom && m.userId !== live.hostId ? ['eye', looksAt] : ['warning', 'Sin conexión'];
  };
  const rows = [
    ...live.members.map((m) => ({ id: m.userId, name: m.userId === me ? 'Tú' : m.displayName, photo: m.avatarUrl, avatar: m.displayName, place: placeOf(m) })),
    ...guests.map((g) => ({ id: g.id, name: g.name, photo: null, avatar: g.name, place: ['eye', looksAt] as [IconName, string] })),
  ];
  return (
    <List inset={68}>
      {rows.map(({ id, name, photo, avatar, place: [icon, text] }) => (
        <View key={id} accessible accessibilityLabel={`${name}. ${text}`}>
          <ListRow title={name} subtitle={text} left={<Avatar name={avatar} photo={photo} />} right={<Icon name={icon} size={18} color={colors.textMuted} />} />
        </View>
      ))}
    </List>
  );
}

const styles = StyleSheet.create({
  footer: { gap: space.sm },
  answers: { flexDirection: 'row', gap: space.sm },
  answer: { flex: 1 },
  apart: { paddingHorizontal: space.lg, paddingVertical: space.md, gap: space.xs },
});
