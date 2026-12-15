import { Stack } from 'expo-router';

import { NotificationPrefsForm } from '@/features/settings/NotificationPrefsForm';
import { ProfileGate } from '@/features/settings/ProfileGate';
import { Screen } from '@/ui';

export default function NotificationSettingsScreen() {
  return (
    <ProfileGate>
      {(profile) => (
        <Screen inSheet>
      <Stack.Screen options={{ title: 'Notificaciones' }} />
          <NotificationPrefsForm profile={profile} />
        </Screen>
      )}
    </ProfileGate>
  );
}
