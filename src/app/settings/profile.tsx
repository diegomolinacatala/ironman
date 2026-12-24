import { Stack } from 'expo-router';

import { PrivacyCard, SharedSports } from '@/features/account/PrivacyCard';
import { KeyboardAvoider } from '@/features/settings/KeyboardAvoider';
import { ProfileForm } from '@/features/settings/ProfileForm';
import { ProfileGate } from '@/features/settings/ProfileGate';
import { Screen, Section } from '@/ui';

export default function ProfileSettingsScreen() {
  return (
    <KeyboardAvoider>
      <ProfileGate>
        {(profile) => (
          <Screen inSheet>
            <Stack.Screen options={{ title: 'Perfil y zonas' }} />
            <ProfileForm profile={profile} />
            <Section title="Qué ven tus amigos">
              <PrivacyCard profile={profile} />
            </Section>
            <Section title="Qué se publica en Juntos">
              <SharedSports />
            </Section>
          </Screen>
        )}
      </ProfileGate>
    </KeyboardAvoider>
  );
}
