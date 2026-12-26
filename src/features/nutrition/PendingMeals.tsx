import { Image, StyleSheet } from 'react-native';

import { formatDayShort } from '@/domain/dates';
import { isWaiting, type MealBlock, type QueuedMeal } from '@/features/meal/mealQueue';
import { mealPhotoUri } from '@/integrations/camera/mealPhoto';
import { Icon, List, ListRow, radius, useTheme } from '@/ui';

const THUMB = 44;
const BLOCKED_TITLE: Readonly<Record<MealBlock, string>> = {
  consent: 'Sin permiso para la IA',
  no_food: 'No veo comida en la foto',
  failed: 'No se ha podido analizar',
};

/** Photos the AI has not read yet, and those only the athlete can finish. */
export function PendingMeals({ meals, onOpen }: { meals: readonly QueuedMeal[]; onOpen: (meal: QueuedMeal) => void }) {
  const { colors } = useTheme();
  if (meals.length === 0) return null;
  return (
    <List>
      {meals.map((meal) => {
        const uri = mealPhotoUri(meal.id);
        const waiting = isWaiting(meal) ? (meal.offline ? 'Sin conexión: se analizará después' : 'Se analizará en cuanto se pueda') : 'Analizando la foto';
        return (
          <ListRow
            key={meal.id}
            title={meal.blocked ? BLOCKED_TITLE[meal.blocked] : waiting}
            subtitle={`${formatDayShort(meal.date)} · ${meal.time}`}
            left={
              uri ? (
                <Image source={{ uri }} accessible={false} style={[styles.thumb, { backgroundColor: colors.surfaceAlt }]} />
              ) : (
                <Icon name="camera" size={22} color={colors.textMuted} />
              )
            }
            onPress={() => onOpen(meal)}
          />
        );
      })}
    </List>
  );
}

const styles = StyleSheet.create({
  thumb: { width: THUMB, height: THUMB, borderRadius: radius.sm },
});
