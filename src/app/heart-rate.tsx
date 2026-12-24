import { Stack } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useUpdateProfile } from '@/data/queries';
import { ModalCancel, closeModal } from '@/features/workouts/ModalClose';
import { errorMessage, logger } from '@/lib/logger';
import { Button, Screen, Text, haptics, space } from '@/ui';

/** /heart-rate: may friends see the heart rate? Opens once by itself (`useHeartRatePrompt`); closing it shares nothing. */
export default function HeartRateScreen() {
  const update = useUpdateProfile();
  const [error, setError] = useState<string | null>(null);

  const answer = async (shareHeartRate: boolean) => {
    setError(null);
    try {
      await update.mutateAsync({ shareHeartRate });
      haptics.success();
      closeModal();
    } catch (err) {
      logger.warn('heart rate answer failed', err);
      setError(errorMessage(err, 'No se pudo guardar. Inténtalo de nuevo.'));
    }
  };

  return (
    <>
      <Stack.Screen options={{ headerLeft: () => <ModalCancel label="Cerrar" /> }} />
      <Screen
        inSheet
        footer={
          <View style={styles.answers}>
            {/* The same look for both: neither is the one we would rather have. */}
            <Button label="No" variant="secondary" size="lg" disabled={update.isPending} style={styles.answer} onPress={() => void answer(false)} />
            <Button label="Sí" variant="secondary" size="lg" disabled={update.isPending} style={styles.answer} onPress={() => void answer(true)} />
          </View>
        }>
        <View style={styles.body}>
          <Text variant="title" accessibilityRole="header">
            ¿Compartes tu pulso con tus amigos?
          </Text>
          <Text variant="body">Verán la gráfica, la media, la máxima y las zonas de tus entrenos, también de los que ya has hecho.</Text>
          <Text variant="body" color="textMuted">
            Ahora solo lo ves tú. Puedes cambiarlo cuando quieras en Tú › Perfil y zonas.
          </Text>
          {error ? (
            <Text variant="caption" color="danger" accessibilityLiveRegion="polite">
              {error}
            </Text>
          ) : null}
        </View>
      </Screen>
    </>
  );
}

const styles = StyleSheet.create({
  answers: { flexDirection: 'row', gap: space.sm },
  answer: { flex: 1 },
  body: { gap: space.md },
});
