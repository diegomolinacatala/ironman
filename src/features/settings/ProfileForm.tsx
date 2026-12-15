import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import type { AthleteLevel, Profile, ProfilePatch, Thresholds, TrainableSport } from '@/domain/types';
import { COACH_NOTES_MAX } from '@/features/account/coachNotesModel';
import { Button, ErrorNotice, SectionHeader, Text, TextField, space } from '@/ui';

import { SportsLevelPicker } from './SportsLevelPicker';
import { ThresholdsEditor } from './ThresholdsEditor';
import { parseThresholdInputs, thresholdsToInputs, type ThresholdInputs } from './thresholdsModel';
import { UsernameField } from './UsernameField';
import { useProfileSave } from './useProfileSave';
import { useUsernameCheck } from './useUsernameCheck';

function sameThresholds(a: Thresholds, b: Thresholds): boolean {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]) as Set<keyof Thresholds>;
  return [...keys].every((key) => a[key] === b[key]);
}

type ProfileFields = Required<Pick<ProfilePatch, 'displayName' | 'username' | 'sports' | 'level' | 'thresholds' | 'coachNotes'>>;

/** Only what the athlete changed: a stale copy of the rest must not overwrite newer data (the coach adds notes). */
export function changedProfilePatch(profile: Profile, next: ProfileFields): ProfilePatch {
  const patch: ProfilePatch = {};
  if (next.displayName !== profile.displayName) patch.displayName = next.displayName;
  if (next.username !== profile.username) patch.username = next.username;
  if (next.sports.length !== profile.sports.length || next.sports.some((s) => !profile.sports.includes(s))) patch.sports = next.sports;
  if (next.level !== profile.level) patch.level = next.level;
  if (!sameThresholds(next.thresholds, profile.thresholds ?? {})) patch.thresholds = next.thresholds;
  if (next.coachNotes !== (profile.coachNotes ?? null)) patch.coachNotes = next.coachNotes;
  return patch;
}

/** Editable profile: identity, sports & level, thresholds and coach notes. */
export function ProfileForm({ profile }: { profile: Profile }) {
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [username, setUsername] = useState(profile.username);
  const [sports, setSports] = useState<TrainableSport[]>(profile.sports);
  const [level, setLevel] = useState<AthleteLevel>(profile.level);
  const [thresholds, setThresholds] = useState<ThresholdInputs>(() => thresholdsToInputs(profile.thresholds));
  const [coachNotes, setCoachNotes] = useState(profile.coachNotes ?? '');
  const check = useUsernameCheck(username, profile.username);
  const parsed = useMemo(() => parseThresholdInputs(thresholds, profile.thresholds), [thresholds, profile.thresholds]);
  const { save, saving, error } = useProfileSave();

  const nameError = displayName.trim().length === 0 ? 'Escribe tu nombre' : null;
  const canSave = !nameError && !check.error && check.available !== false && sports.length > 0 && parsed.isValid;

  const onSave = () =>
    save(
      changedProfilePatch(profile, {
        displayName: displayName.trim(),
        username,
        sports,
        level,
        thresholds: parsed.thresholds,
        coachNotes: coachNotes.trim() ? coachNotes.trim() : null,
      }),
      { goBack: true },
    );

  return (
    <View style={styles.wrap}>
      <SectionHeader title="Quién eres" />
      <TextField
        label="Nombre"
        value={displayName}
        onChangeText={setDisplayName}
        autoCapitalize="words"
        maxLength={60}
        error={nameError}
      />
      <UsernameField value={username} onChange={setUsername} check={check} />

      <SectionHeader title="Deportes y nivel" />
      <SportsLevelPicker sports={sports} level={level} onChangeSports={setSports} onChangeLevel={setLevel} />

      <SectionHeader title="Umbrales" />
      <ThresholdsEditor value={thresholds} onChange={setThresholds} />

      <SectionHeader title="Lo que tu coach debe saber" />
      <TextField
        value={coachNotes}
        onChangeText={setCoachNotes}
        multiline
        maxLength={Math.max(COACH_NOTES_MAX, profile.coachNotes?.length ?? 0)}
        placeholder="Lo que tu coach debe saber: dieta, lesiones previas, preferencias…"
        hint={`El coach de la app y tu Claude lo leen siempre. ${coachNotes.length}/${COACH_NOTES_MAX}`}
      />

      {error ? <ErrorNotice message={error} /> : null}
      <Button label="Guardar" size="lg" fullWidth loading={saving} disabled={!canSave} onPress={() => void onSave()} />
      {!canSave ? (
        <Text variant="caption" color="textMuted" align="center">
          Revisa los campos marcados para poder guardar.
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.lg },
});
