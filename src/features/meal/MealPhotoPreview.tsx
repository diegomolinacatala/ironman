import { Image, StyleSheet } from 'react-native';

import type { MealPhoto } from '@/integrations/camera/mealPhoto';
import { WorkSteps, radius, useTheme } from '@/ui';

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

/** The estimate is one request: the photo is ready, the food and its numbers are on their way. */
export function AnalyzingState({ hasPhoto }: { hasPhoto: boolean }) {
  return (
    <WorkSteps
      title="Analizando tu comida"
      job="meal"
      steps={[
        { label: hasPhoto ? 'Foto lista' : 'Descripción lista', state: 'done' },
        { label: 'Reconocer los alimentos', state: 'active' },
        { label: 'Calcular calorías y macros', state: 'active' },
      ]}
    />
  );
}

const styles = StyleSheet.create({
  photo: { width: '100%', maxHeight: 320, borderRadius: radius.lg },
});
