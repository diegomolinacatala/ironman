import { Image, StyleSheet, View } from 'react-native';

import type { MealPhoto } from '@/integrations/camera/mealPhoto';
import { Loading, radius, space, useTheme } from '@/ui';

const MAX_RATIO = 4 / 3;
const MIN_RATIO = 3 / 4;

/** Photo at the top of the flow (aspect ratio kept within sensible bounds). */
export function MealPhotoPreview({ photo }: { photo: MealPhoto }) {
  const { colors } = useTheme();
  const ratio = photo.width > 0 && photo.height > 0 ? photo.width / photo.height : 1;
  return (
    <Image
      source={{ uri: photo.uri }}
      accessibilityLabel="Foto de tu comida"
      resizeMode="cover"
      style={[styles.photo, { aspectRatio: Math.min(MAX_RATIO, Math.max(MIN_RATIO, ratio)), backgroundColor: colors.surfaceAlt }]}
    />
  );
}

/** Static blocks where the result will appear; the spinner only shows after 300 ms. */
export function AnalyzingState() {
  const { colors } = useTheme();
  const block = { backgroundColor: colors.surfaceAlt };
  return (
    <View style={styles.analyzing}>
      <Loading label="Analizando" />
      <View style={styles.macros}>
        {[0, 1, 2, 3].map((i) => (
          <View key={i} style={[styles.macro, block]} />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  photo: { width: '100%', maxHeight: 320, borderRadius: radius.lg },
  analyzing: { gap: space.md },
  macros: { flexDirection: 'row', gap: space.sm },
  macro: { flex: 1, height: 64, borderRadius: radius.md },
});
