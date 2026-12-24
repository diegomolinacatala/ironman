import { Image, StyleSheet } from 'react-native';

import { isPendingId } from '@/data/optimistic';
import { mealLabel } from '@/domain/labels';
import type { NutritionLog, UUID } from '@/domain/types';
import { formatDecimal } from '@/features/progress/format';
import { mealPhotoUri } from '@/integrations/camera/mealPhoto';
import { List, ListRow, Section, radius, useTheme } from '@/ui';

import type { SlotGroup } from './nutritionModel';

function macrosText(log: NutritionLog): string | undefined {
  const parts = [
    log.kcal != null ? `${Math.round(log.kcal)} kcal` : null,
    log.carbsG != null ? `${formatDecimal(log.carbsG)} g HC` : null,
    log.proteinG != null ? `${formatDecimal(log.proteinG)} g prot.` : null,
    log.fatG != null ? `${formatDecimal(log.fatG)} g grasa` : null,
  ].filter((p): p is string => p !== null);
  return parts.length > 0 ? parts.join(' · ') : undefined;
}

export interface MealGroupProps {
  group: SlotGroup;
  /** Tapping an entry opens it (where it is deleted). */
  onOpen: (log: NutritionLog) => void;
}

const THUMB = 44;

/** Photo of the entry taken with the camera (kept only on this phone). */
function MealThumb({ id }: { id: UUID }) {
  const { colors } = useTheme();
  const uri = mealPhotoUri(id);
  if (!uri) return null;
  return (
    <Image
      source={{ uri }}
      testID={`meal-photo-${id}`}
      accessibilityIgnoresInvertColors
      accessible={false}
      resizeMode="cover"
      style={[styles.thumb, { backgroundColor: colors.surfaceAlt }]}
    />
  );
}

/** One meal slot («Desayuno») as a titled list: description and macros. */
export function MealGroup({ group, onOpen }: MealGroupProps) {
  return (
    <Section title={mealLabel(group.slot)}>
      <List>
        {group.entries.map((log) => (
          <ListRow
            key={log.id}
            title={log.description}
            subtitle={isPendingId(log.id) ? 'Guardando…' : macrosText(log)}
            left={<MealThumb id={log.id} />}
            // Without its real id it can be neither opened nor deleted yet.
            onPress={isPendingId(log.id) ? undefined : () => onOpen(log)}
          />
        ))}
      </List>
    </Section>
  );
}

const styles = StyleSheet.create({
  thumb: { width: THUMB, height: THUMB, borderRadius: radius.sm },
});
