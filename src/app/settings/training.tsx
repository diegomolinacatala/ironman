import { Stack } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { isDefaultTrainingPrefs, trainingPrefsSummary } from '@/domain/trainingPrefs';
import type { Profile, TrainingPrefs } from '@/domain/types';
import { KeyboardAvoider } from '@/features/settings/KeyboardAvoider';
import { ProfileGate } from '@/features/settings/ProfileGate';
import { TrainingPrefsEditor } from '@/features/settings/TrainingPrefsEditor';
import { editablePrefs, prefSportsOf, prefsToSave } from '@/features/settings/trainingPrefsModel';
import { useProfileSave } from '@/features/settings/useProfileSave';
import { Button, ErrorNotice, Screen, Text, space } from '@/ui';

export default function TrainingPrefsScreen() {
  return <ProfileGate>{(profile) => <TrainingPrefsForm profile={profile} />}</ProfileGate>;
}

function TrainingPrefsForm({ profile }: { profile: Profile }) {
  const [value, setValue] = useState<TrainingPrefs>(() => editablePrefs(profile.trainingPrefs));
  const { save, saving, error } = useProfileSave();
  const auto = isDefaultTrainingPrefs(value);
  const summary = trainingPrefsSummary(value);
  return (
    <KeyboardAvoider>
      <Screen
        inSheet
        contentStyle={error ? styles.roomForError : undefined}
        footer={
          <View style={styles.footer} testID="training-prefs-footer">
            {error ? <ErrorNotice message={error} /> : null}
            <Button
              label="Guardar"
              size="lg"
              fullWidth
              loading={saving}
              onPress={() => void save({ trainingPrefs: prefsToSave(value) }, { goBack: true })}
            />
          </View>
        }>
        <Stack.Screen options={{ title: 'Preferencias' }} />
        {auto ? null : (
          <View style={styles.summary}>
            {summary ? (
              <Text variant="callout" color="textMuted" testID="training-prefs-summary">
                {summary}
              </Text>
            ) : null}
            <Button label="Volver a automático" variant="ghost" size="sm" onPress={() => setValue(editablePrefs(null))} />
          </View>
        )}
        <TrainingPrefsEditor value={value} onChange={setValue} sports={prefSportsOf(profile.sports)} />
      </Screen>
    </KeyboardAvoider>
  );
}

const styles = StyleSheet.create({
  footer: { gap: space.sm },
  summary: { gap: space.xs, alignItems: 'flex-start' },
  roomForError: { paddingBottom: 200 },
});
