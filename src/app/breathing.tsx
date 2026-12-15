import { Stack } from 'expo-router';

import { BreathingSession } from '@/features/stress/BreathingSession';
import { ModalCancel, closeModal } from '@/features/workouts/ModalClose';
import { Screen } from '@/ui';

/** /breathing: three minutes of slow breathing (modal). Opened from the bedtime reminder and Tú › Respiración. */
export default function BreathingScreen() {
  return (
    <>
      <Stack.Screen options={{ title: '', headerLeft: () => <ModalCancel label="Cerrar" /> }} />
      <Screen inSheet scroll={false} accessibilityLabel="Respiración guiada" contentStyle={{ flex: 1 }}>
        <BreathingSession onClose={closeModal} />
      </Screen>
    </>
  );
}
