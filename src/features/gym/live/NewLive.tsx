import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useAuth } from '@/data/context';
import { useCreateGymLive, useFriends, useMyGymLives, useWorkout } from '@/data/queries';
import { exerciseById } from '@/domain/gym/catalogue';
import type { TableInput } from '@/domain/gym/generator';
import { buildJointPlan } from '@/domain/gym/pair';
import { planMinutes } from '@/domain/gym/session';
import { tableForWorkout } from '@/domain/gym/steps';
import { GYM_GOALS } from '@/domain/gym/types';
import { ATHLETE_LEVELS, levelLabel } from '@/domain/labels';
import type { UUID } from '@/domain/types';
import { prepareSession, readCurrentSession, useDropMade } from '@/features/gym/currentSession';
import { readExplained } from '@/features/gym/session/memory';
import { FIGURE_OPTIONS, GOAL_LABEL } from '@/features/gym/settings/gymOptions';
import { askedFor, type TableParams } from '@/features/gym/table/tableModel';
import { splitFriends } from '@/features/social/friendModel';
import { confirmAsync } from '@/features/workouts/confirm';
import { FormFooter } from '@/features/workouts/FormFooter';
import { FormScreen } from '@/features/workouts/FormScreen';
import { errorMessage, logger } from '@/lib/logger';
import { Button, Chip, EmptyState, ErrorNotice, Loading, Screen, Section, Segmented, Text, TextField, haptics, space } from '@/ui';

import { askedKg, isCalm, MAX_OTHERS, saveSetup, setupOf, type GuestDraft } from './liveModel';
import { useMyPart } from './useMyPart';

const NAME_MAX = 20;

/** `/gym/live/new?workoutId=&goal=&minutes=&place=&kg=`: with whom, and where each one is. */
export function NewLive({ kg, ...params }: TableParams & { kg?: string }) {
  const me = useAuth().session?.userId ?? '';
  const athlete = useMyPart(me);
  const friends = useFriends();
  const lives = useMyGymLives();
  const workout = useWorkout(params.workoutId);
  const create = useCreateGymLive();
  const drop = useDropMade();
  const [chosen, setChosen] = useState<UUID[]>([]);
  const [guests, setGuests] = useState<GuestDraft[]>([]);
  const [apart, setApart] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const running = useRef(false);

  if (athlete.isLoading || friends.isLoading || workout.isLoading) {
    return (
      <Screen inSheet>
        <Loading label="Cargando" />
      </Screen>
    );
  }

  const { restriction } = athlete;
  if (restriction?.noTraining) {
    return (
      <Screen inSheet>
        <EmptyState title={restriction.note} />
      </Screen>
    );
  }
  const own = athlete.input;
  // What the address asks for wins over the planned session, and that one over the settings.
  const planned = workout.data ? { ...own, goal: tableForWorkout(workout.data, own).goal, minutes: workout.data.durationMin, legsEasy: own.legsEasy || workout.data.intensity === 'recovery' } : own;
  const input: TableInput = askedFor(params, planned);
  const { accepted } = splitFriends(friends.data);
  const full = chosen.length + guests.length >= MAX_OTHERS;
  const invites = chosen.length > 0;
  const sameRoom = !invites || !apart;
  const workoutId = params.workoutId ?? null;
  const changeGuest = (index: number, patch: Partial<GuestDraft>) => setGuests((now) => now.map((g, i) => (i === index ? { ...g, ...patch } : g)));

  /** Everybody on this phone: no server, so it also works without coverage. */
  const startHere = async () => {
    const halfway = await readCurrentSession(me);
    if (halfway?.state) {
      const message = 'Si empiezas otra, se pierde lo que hiciste en ella.';
      if (!(await confirmAsync({ title: 'Tienes una sesión a medias', message, confirmLabel: 'Empezar otra', destructive: true }))) return;
    }
    if (halfway && halfway.workoutId !== workoutId) void drop(halfway);
    const { members, guests: party, options } = setupOf(athlete.part(input, true, askedKg(kg)).member, input, guests, true);
    const plan = buildJointPlan(members, options);
    const items = plan.slots.flatMap((slot) => slot.items[me] ?? []);
    if (items.length === 0) throw new Error('No hay ejercicios que podáis hacer con tu material.');
    const calm = isCalm(members);
    // One phone for everybody takes longer than the table of one.
    const minutes = planMinutes({ plan, exercise: exerciseById }, [plan.members], { calm, known: { [me]: await readExplained(me) } });
    await prepareSession({ userId: me, workoutId, table: { goal: input.goal, minutes, items }, plan, guests: party, mode: 'coach', relax: calm });
    router.replace('/gym/session');
  };

  const invite = async () => {
    const open = lives.data?.some((l) => l.hostId === me && l.status === 'live');
    if (open && !(await confirmAsync({ title: 'Tienes otra sesión en marcha', message: 'Al crear esta, la otra se termina.', confirmLabel: 'Crear', destructive: true }))) return;
    const { member, card } = athlete.part(input, sameRoom, askedKg(kg));
    const live = await create.mutateAsync({ friendIds: chosen, sameRoom, card, workoutId });
    if (!live) return;
    await saveSetup(live.id, setupOf(member, input, guests, sameRoom));
    router.replace(`/gym/live/${live.id}`);
  };

  const submit = async () => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError(null);
    try {
      await (invites ? invite() : startHere());
    } catch (e) {
      logger.warn('gym live: not created', e);
      haptics.warning();
      setError(errorMessage(e));
    } finally {
      running.current = false;
      setBusy(false);
    }
  };

  // Without knowing the injuries, the others would get exercises this athlete cannot do.
  const unknown = invites && athlete.incomplete;
  return (
    <FormScreen
      inSheet
      footer={
        <FormFooter errors={[error]}>
          {invites ? <SharedNote who="Quien acepte" /> : null}
          <Button label={invites ? 'Invitar' : 'Empezar'} size="lg" fullWidth loading={busy} disabled={unknown || chosen.length + guests.length === 0} onPress={() => void submit()} />
        </FormFooter>
      }>
      {athlete.incomplete ? <ErrorNotice message="No se han podido cargar todos tus datos." onRetry={athlete.retry} /> : null}
      {restriction ? <Text variant="callout">{restriction.note}</Text> : null}
      <Section title="Con quién">
        {friends.error ? <ErrorNotice message={errorMessage(friends.error, 'No se han podido cargar tus amigos.')} onRetry={() => void friends.refetch()} /> : null}
        <View style={styles.chips}>
          {accepted.map(({ profile }) => {
            const selected = chosen.includes(profile.id);
            return (
              <Chip
                key={profile.id}
                label={profile.displayName}
                icon={selected ? 'check' : 'add'}
                selected={selected}
                disabled={full && !selected}
                onPress={() => setChosen((now) => (selected ? now.filter((id) => id !== profile.id) : [...now, profile.id]))}
              />
            );
          })}
          <Chip
            label="Alguien sin la app"
            icon="add"
            disabled={full}
            onPress={() => setGuests((now) => [...now, { name: '', goal: input.goal, level: 'beginner', figure: athlete.settings.figure }])}
          />
        </View>
      </Section>
      {guests.map((guest, i) => (
        <GuestFields key={i} guest={guest} onChange={(patch) => changeGuest(i, patch)} onRemove={() => setGuests((now) => now.filter((_, at) => at !== i))} />
      ))}
      {invites ? (
        <Section title="Dónde">
          <Segmented
            accessibilityLabel="Dónde entrenáis"
            options={[
              { value: 'same', label: 'Mismo sitio' },
              { value: 'apart', label: 'Cada uno en el suyo' },
            ]}
            value={apart ? 'apart' : 'same'}
            onChange={(value) => setApart(value === 'apart')}
          />
        </Section>
      ) : null}
    </FormScreen>
  );
}

/** What the others see, told before sharing it. */
export function SharedNote({ who }: { who: string }) {
  return (
    <Text variant="caption" color="textMuted">
      {`${who} verá tu objetivo, tu nivel, tu coach, tus pesos y qué ejercicios no haces, nunca por qué.`}
    </Text>
  );
}

function GuestFields({ guest, onChange, onRemove }: { guest: GuestDraft; onChange: (patch: Partial<GuestDraft>) => void; onRemove: () => void }) {
  return (
    <Section title={guest.name.trim() || 'Sin la app'} action={{ label: 'Quitar', onPress: onRemove }}>
      <View style={styles.fields}>
        <TextField value={guest.name} onChangeText={(name) => onChange({ name })} placeholder="Nombre" accessibilityLabel="Nombre" maxLength={NAME_MAX} autoCorrect={false} />
        <View style={styles.chips}>
          {GYM_GOALS.map((goal) => (
            <Chip key={goal} label={GOAL_LABEL[goal]} selected={guest.goal === goal} onPress={() => onChange({ goal })} />
          ))}
        </View>
        <View style={styles.chips}>
          {ATHLETE_LEVELS.map((level) => (
            <Chip key={level} label={levelLabel(level)} selected={guest.level === level} onPress={() => onChange({ level })} />
          ))}
        </View>
        <Segmented accessibilityLabel="Cuerpo" options={FIGURE_OPTIONS} value={guest.figure} onChange={(figure) => onChange({ figure })} />
      </View>
    </Section>
  );
}

const styles = StyleSheet.create({
  fields: { gap: space.lg },
  // Rows far enough apart for 44 pt to touch.
  chips: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space.sm, rowGap: space.md },
});
