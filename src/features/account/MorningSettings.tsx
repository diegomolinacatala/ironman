import { router } from 'expo-router';
import { Linking, Platform, StyleSheet, View } from 'react-native';

import { journalHabitsOf } from '@/domain/habitCatalog';
import type { ISOTime, Profile } from '@/domain/types';
import { TimeField } from '@/features/workouts/DateField';
import { useNotificationPermission } from '@/integrations/hooks';
import { Button, ErrorNotice, List, ListRow, Text, space } from '@/ui';

import { MorningModeFields } from '../settings/MorningModeFields';
import { SwitchRow } from '../settings/SwitchRow';
import { useMorningPrefs } from './useMorningPrefs';

/**
 * Rutina de la mañana: the report on/off, when it arrives (fixed time or on waking) and the
 * habits the check-in asks about. Optimistic, time debounced, saves serialized (`useMorningPrefs`).
 */
export function MorningSettings({ profile }: { profile: Profile }) {
  const notifications = useNotificationPermission();
  const { prefs, error, setEnabled, setTime, setWake } = useMorningPrefs(profile);
  const denied = Platform.OS !== 'web' && notifications.status === 'denied';

  const toggle = async (on: boolean) => {
    await setEnabled(on);
    if (on && Platform.OS !== 'web' && notifications.status === 'undetermined') await notifications.request();
  };

  return (
    <>
      <List>
        <SwitchRow title="Informe de la mañana" value={prefs.morningSummary} onChange={(on) => void toggle(on)}>
          <MorningModeFields
            prefs={prefs}
            onChange={(patch) => void setWake(patch)}
            timeControl={
              <TimeField
                label="Hora del informe"
                value={prefs.morningTime}
                optional={false}
                onChange={(time: ISOTime | null) => {
                  if (time && time !== prefs.morningTime) setTime(time);
                }}
              />
            }
          />
          {prefs.morningMode === 'wake' ? (
            <Button
              label="Franja de despertar"
              variant="ghost"
              size="sm"
              onPress={() => router.push('/settings/notifications')}
              accessibilityHint="Abre Notificaciones: tu franja habitual y cuándo llega si el reloj no dice nada"
            />
          ) : null}
        </SwitchRow>
        <ListRow title="Hábitos" value={String(journalHabitsOf(profile).length)} onPress={() => router.push('/settings/journal')} />
      </List>
      {denied && prefs.morningSummary ? (
        <View style={styles.denied}>
          <Text variant="callout" style={styles.flex}>
            Los avisos están desactivados en Ajustes.
          </Text>
          <Button label="Abrir Ajustes" size="sm" variant="secondary" onPress={() => void Linking.openSettings()} />
        </View>
      ) : null}
      {error ? <ErrorNotice message={error} /> : null}
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  denied: { flexDirection: 'row', alignItems: 'center', gap: space.md },
});
