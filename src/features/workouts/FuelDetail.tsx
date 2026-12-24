import { StyleSheet, View } from 'react-native';

import { FUELING_DISCLAIMER } from '@/domain/constants';
import type { FuelItem, FuelPart } from '@/domain/fueling';
import { foodOf } from '@/domain/recipeMatch';
import type { NutritionProfile } from '@/domain/types';
import { LABEL_NOTE, foodName, ingredientAmount } from '@/features/food/foodModel';
import { Text, space, useTheme } from '@/ui';

import { a11ySentences } from './format';
import { FuelIcon } from './FuelIcon';

/** «60 g de pan de barra», «1 plátano»; only the name without grams. */
function partText({ food, grams }: FuelPart): string {
  const name = foodName(food).toLowerCase();
  if (grams === null) return name;
  const amount = ingredientAmount(food, grams);
  return foodOf(food).unit ? amount : `${amount} de ${name}`;
}

/** «Por ejemplo, 60 g de pan de barra, 15 g de miel y 1 plátano», or null without a plate. */
export function exampleText(parts: readonly FuelPart[]): string | null {
  const texts = parts.map(partText);
  const last = texts.pop();
  if (!last) return null;
  return `Por ejemplo, ${texts.length > 0 ? `${texts.join(', ')} y ` : ''}${last}`;
}

function FuelRow({ item }: { item: FuelItem }) {
  const { colors } = useTheme();
  const example = exampleText(item.example);
  return (
    <View accessible accessibilityLabel={a11ySentences([item.when, item.what, item.how, example])} style={styles.row}>
      <FuelIcon name={item.icon} color={colors.text} />
      <View style={styles.body}>
        <Text variant="caption" color="textMuted">
          {item.when}
        </Text>
        <Text variant="bodyStrong">{item.what}</Text>
        {item.how ? <Text variant="callout">{item.how}</Text> : null}
        {example ? (
          <Text variant="callout" color="textMuted">
            {example}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

export interface FuelDetailProps {
  items: readonly FuelItem[];
  profile: Pick<NutritionProfile, 'allergens'> | null;
}

/** What each icon of the card means: when, what, how much and a plate that brings it. */
export function FuelDetail({ items, profile }: FuelDetailProps) {
  return (
    <View style={styles.root}>
      {items.map((item) => (
        <FuelRow key={`${item.phase}-${item.icon}`} item={item} />
      ))}
      <Text variant="caption" color="textMuted">
        {[profile?.allergens.length ? LABEL_NOTE : null, FUELING_DISCLAIMER].filter(Boolean).join(' ')}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: space.lg },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  body: { flex: 1, gap: 2 },
});
