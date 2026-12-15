import { Stack } from 'expo-router';

import { JournalHabitsPicker } from '@/features/settings/JournalHabitsPicker';
import { ProfileGate } from '@/features/settings/ProfileGate';
import { Screen } from '@/ui';

export default function JournalHabitsScreen() {
  return (
    <ProfileGate>
      {(profile) => (
        <Screen inSheet>
          <Stack.Screen options={{ title: 'Hábitos' }} />
          <JournalHabitsPicker profile={profile} />
        </Screen>
      )}
    </ProfileGate>
  );
}
