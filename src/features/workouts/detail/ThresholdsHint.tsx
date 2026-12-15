import { Pressable, StyleSheet } from 'react-native';

import { PRESS_OPACITY, Text, haptics } from '@/ui';

export const HR_HINT_TEXT = 'Añade tu FC umbral o tu FC máxima en Tú › Perfil y verás pulsaciones';

/** Quiet link to the thresholds editor when the session can't show heart rate yet. */
export function ThresholdsHint({ onPress }: { onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={HR_HINT_TEXT}
      onPress={() => {
        haptics.tap();
        onPress();
      }}
      style={({ pressed }) => [styles.row, pressed && { opacity: PRESS_OPACITY }]}>
      <Text variant="callout" color="accentInk">
        Añadir FC umbral
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
});
