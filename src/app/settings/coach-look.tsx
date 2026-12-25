import { Stack, useLocalSearchParams } from 'expo-router';

import { BuddyLookPicker } from '@/features/buddy/BuddyLookPicker';
import { ModalCancel } from '@/features/workouts/ModalClose';
import { Screen } from '@/ui';

export default function CoachLookScreen() {
  // Over the chat it is a sheet of its own, without a back arrow.
  const { from } = useLocalSearchParams<{ from?: string }>();
  return (
    <Screen inSheet>
      {from === 'chat' ? <Stack.Screen options={{ headerLeft: () => <ModalCancel label="Cerrar" /> }} /> : null}
      <BuddyLookPicker />
    </Screen>
  );
}
