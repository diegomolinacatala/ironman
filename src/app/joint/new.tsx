/**
 * Proponer quedada (modal). Prefilled from route params
 * (?friendId&friendIds&date&sport&startTime&durationMin&fromWorkoutId&title&intensity&location&open;
 * `friendIds` is comma-separated: «Repetir la semana que viene» invites the same people).
 * Nothing is sent until the athlete taps the button.
 * `?edit=<id>`: the organizer changes an existing quedada (invitees stay as they are).
 */
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useFriends, useJointSession, useJointSessions, useProposeJointSession, useUpdateJointSession } from '@/data/queries';
import { addDays, formatDuration, todayISO } from '@/domain/dates';
import type { Friend, ISODate, JointSession, Sport, UUID } from '@/domain/types';
import { splitFriends } from '@/features/social/friendModel';
import { ConflictPreview } from '@/features/together/ConflictPreview';
import { DayChips } from '@/features/together/DayChips';
import {
  defaultTitle,
  formFromSession,
  initialForm,
  JOINT_LIMITS,
  normalizeTime,
  parseJointParams,
  toJointDraft,
  toJointPatch,
  validateJointForm,
  type JointForm,
} from '@/features/together/jointForm';
import { RECENT_PLACES_DAYS, recentPlaces } from '@/features/together/jointModel';
import { FieldLabel, FriendChips, IntensityChips, SportChips, TimeInput } from '@/features/together/JointFormFields';
import { FormFooter } from '@/features/workouts/FormFooter';
import { FormScreen } from '@/features/workouts/FormScreen';
import { ModalCancel } from '@/features/workouts/ModalClose';
import { errorMessage, logger } from '@/lib/logger';
import { Button, Chip, Disclosure, EmptyState, ErrorNotice, Screen, SkeletonBlocks, Stepper, Tag, TextField, haptics, space, useTheme } from '@/ui';

function toggle(ids: readonly UUID[], id: UUID): UUID[] {
  return ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];
}

function useSubmit(form: JointForm, today: ISODate, editing: JointSession | null) {
  const propose = useProposeJointSession();
  const update = useUpdateJointSession();
  const [error, setError] = useState<string | null>(null);
  const submit = async () => {
    const problem = validateJointForm(form, today, editing !== null);
    if (problem) {
      haptics.warning();
      setError(problem);
      return;
    }
    setError(null);
    try {
      if (editing) {
        const patch = toJointPatch(form, editing);
        if (Object.keys(patch).length > 0) await update.mutateAsync({ id: editing.id, patch });
        haptics.success();
        router.back();
        return;
      }
      const session = await propose.mutateAsync(toJointDraft(form));
      haptics.success();
      router.replace(`/joint/${encodeURIComponent(session.id)}`);
    } catch (e) {
      logger.warn(editing ? 'update joint session failed' : 'propose joint session failed', e);
      setError(errorMessage(e, editing ? 'No se ha podido cambiar la quedada.' : 'No se ha podido enviar la invitación.'));
    }
  };
  return { submit, error, clearError: () => setError(null), pending: propose.isPending || update.isPending };
}

function submitLabel(editing: boolean, isOpen: boolean, invitees: number): string {
  if (editing) return 'Guardar';
  if (invitees === 0 && isOpen) return 'Abrir';
  return 'Proponer';
}

/** Before writing: where we have already met, or are going to. */
function RecentPlaces({ today, onPick }: { today: ISODate; onPick: (place: string) => void }) {
  const range = useMemo(() => ({ from: addDays(today, -RECENT_PLACES_DAYS), to: addDays(today, RECENT_PLACES_DAYS) }), [today]);
  const places = recentPlaces(useJointSessions(range).data ?? []);
  if (places.length === 0) return null;
  return (
    <View style={styles.places} accessibilityLabel="Lugares recientes">
      {places.map((place) => (
        <Chip key={place} label={place} onPress={() => onPick(place)} />
      ))}
    </View>
  );
}

interface JointNewFormProps {
  friends: readonly Friend[];
  initial: JointForm;
  today: ISODate;
  /** Edit mode: the quedada being changed. */
  editing?: JointSession | null;
}

function JointNewForm({ friends, initial, today, editing = null }: JointNewFormProps) {
  const { colors } = useTheme();
  const [form, setForm] = useState<JointForm>(initial);
  const [titleTouched, setTitleTouched] = useState(initial.title !== defaultTitle(initial.sport));
  const { submit, error, clearError, pending } = useSubmit(form, today, editing);
  const update = (patch: Partial<JointForm>) => {
    clearError();
    setForm((current) => ({ ...current, ...patch }));
  };
  const setSport = (sport: Sport) => update(titleTouched ? { sport } : { sport, title: defaultTitle(sport) });
  const time = normalizeTime(form.time);
  const invitees = friends.filter((f) => form.inviteeIds.includes(f.profile.id));
  const label = submitLabel(editing !== null, form.isOpen, invitees.length);

  // The error lives in the pinned footer: the form is long and the button is always on screen.
  const footer = (
    <FormFooter errors={[error]}>
      <Button label={label} size="lg" fullWidth loading={pending} onPress={() => void submit()} />
    </FormFooter>
  );

  return (
    <FormScreen inSheet footer={footer}>
      <Stack.Screen options={{ headerLeft: () => <ModalCancel />, ...(editing ? { title: 'Cambiar quedada' } : {}) }} />
      {editing ? null : (
        <View style={styles.group}>
          <FieldLabel>Con quién</FieldLabel>
          <FriendChips friends={friends} selected={form.inviteeIds} onToggle={(id) => update({ inviteeIds: toggle(form.inviteeIds, id) })} />
        </View>
      )}
      <SportChips value={form.sport} onChange={setSport} />
      <View style={styles.group}>
        <FieldLabel>Día</FieldLabel>
        <DayChips value={form.date} today={today} onChange={(date) => update({ date })} />
      </View>
      <View style={styles.group}>
        <FieldLabel>Hora</FieldLabel>
        <TimeInput value={form.time} onChange={(value) => update({ time: value })} />
      </View>
      <Stepper
        label="Duración"
        value={form.durationMin}
        onChange={(durationMin) => update({ durationMin })}
        step={JOINT_LIMITS.durationStep}
        min={JOINT_LIMITS.minDuration}
        max={JOINT_LIMITS.maxDuration}
        format={formatDuration}
      />
      <ConflictPreview
        date={form.date}
        today={today}
        startTime={time === 'invalid' ? null : time}
        durationMin={form.durationMin}
        sport={form.sport}
        invitees={invitees}
        excludeWorkoutId={form.fromWorkoutId}
        excludeJointSessionId={editing?.id ?? null}
        onPickTime={(value) => update({ time: value })}
      />
      <TextField
        value={form.location}
        maxLength={JOINT_LIMITS.locationMax}
        onChangeText={(location) => update({ location })}
        placeholder="Lugar"
        accessibilityLabel="Lugar"
      />
      {form.location.trim() ? null : <RecentPlaces today={today} onPick={(location) => update({ location })} />}
      <TextField
        value={form.notes}
        maxLength={JOINT_LIMITS.notesMax}
        onChangeText={(notes) => update({ notes })}
        placeholder="Nota"
        accessibilityLabel="Nota"
      />
      <Disclosure title="Más">
        <View style={styles.group}>
          <TextField
            label="Título"
            value={form.title}
            maxLength={JOINT_LIMITS.titleMax}
            onChangeText={(title) => {
              setTitleTouched(true);
              update({ title });
            }}
            placeholder="Rodaje largo juntos"
          />
          <FieldLabel>Intensidad</FieldLabel>
          <IntensityChips value={form.intensity} onChange={(intensity) => update({ intensity })} />
          <Chip label="Abierta a mis amigos" selected={form.isOpen} onPress={() => update({ isOpen: !form.isOpen })} />
          {form.fromWorkoutId ? (
            <View style={styles.linked}>
              <Tag label="Con tu entreno" color={colors.accentInk} icon="link" />
              <Button label="Quitar" variant="ghost" size="sm" onPress={() => update({ fromWorkoutId: null })} />
            </View>
          ) : null}
        </View>
      </Disclosure>
    </FormScreen>
  );
}

export default function JointNewScreen() {
  const raw = useLocalSearchParams<Record<string, string>>();
  const today = todayISO();
  const friends = useFriends();
  const { accepted } = splitFriends(friends.data);

  if (friends.isLoading) {
    return (
      <Screen inSheet>
        <SkeletonBlocks label="Cargando amigos" shape="form" />
      </Screen>
    );
  }
  if (friends.error) {
    return (
      <Screen inSheet>
        <Stack.Screen options={{ headerLeft: () => <ModalCancel label="Cerrar" /> }} />
        <ErrorNotice message={errorMessage(friends.error, 'No se han podido cargar tus amigos.')} onRetry={() => void friends.refetch()} />
      </Screen>
    );
  }
  if (raw.edit) return <JointEdit id={raw.edit} friends={accepted} today={today} />;
  if (accepted.length === 0) {
    return (
      <Screen inSheet>
        <Stack.Screen options={{ headerLeft: () => <ModalCancel label="Cerrar" /> }} />
        <EmptyState
          icon="together"
          title="Primero, un amigo"
          action={<Button label="Añadir amigo" icon="add" onPress={() => router.replace('/friends/add')} />}
        />
      </Screen>
    );
  }
  const initial = initialForm(parseJointParams(raw), today, accepted.map((f) => f.profile.id));
  return <JointNewForm friends={accepted} initial={initial} today={today} />;
}

function JointEdit({ id, friends, today }: { id: UUID; friends: readonly Friend[]; today: ISODate }) {
  const query = useJointSession(id);
  if (query.isLoading) {
    return (
      <Screen inSheet>
        <SkeletonBlocks label="Cargando quedada" shape="form" />
      </Screen>
    );
  }
  if (query.error || !query.data) {
    return (
      <Screen inSheet>
        <Stack.Screen options={{ headerLeft: () => <ModalCancel label="Cerrar" />, title: 'Cambiar quedada' }} />
        <ErrorNotice
          message={errorMessage(query.error, 'No se ha podido cargar la quedada.')}
          onRetry={() => void query.refetch()}
        />
      </Screen>
    );
  }
  return <JointNewForm friends={friends} initial={formFromSession(query.data)} today={today} editing={query.data} />;
}

const styles = StyleSheet.create({
  places: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  group: { gap: space.sm },
  linked: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
});
