import { Stack } from 'expo-router';

import { CoachVoicePicker } from '@/features/settings/CoachVoicePicker';
import { Screen } from '@/ui';

export default function CoachVoiceScreen() {
  return (
    <Screen inSheet>
      <Stack.Screen options={{ title: 'Voz' }} />
      <CoachVoicePicker />
    </Screen>
  );
}
