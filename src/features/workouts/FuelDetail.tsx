import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { useNutritionProfile } from '@/data/queries';
import { FUELING_DISCLAIMER } from '@/domain/constants';
import type { FuelIconName, FuelItem, FuelPart } from '@/domain/fueling';
import type { TermId } from '@/domain/glossary';
import { foodOf } from '@/domain/recipeMatch';
import { LABEL_NOTE, foodName, ingredientAmount } from '@/features/food/foodModel';
import { ErrorNotice, InfoButton, List, ListRow, Text, space, useTheme } from '@/ui';

import { a11ySentences } from './format';
import { FuelIcon } from './FuelIcon';

const ICON = 24;
/** The rows with a word that needs the «i». */
const TERM: Partial<Record<FuelIconName, TermId>> = { gel: 'carbsPerHour', guava: 'carbsPerHour', electrolytes: 'sodium' };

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
  const term = TERM[item.icon];
  const row = (
    <View accessible accessibilityLabel={a11ySentences([item.when, item.what, item.how, example])} style={[styles.row, term && styles.fill]}>
      <FuelIcon name={item.icon} size={ICON} color={colors.text} />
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
  if (!term) return row;
  // Beside the row, not inside: VoiceOver reads the row as one.
  return (
    <View style={styles.explained}>
      {row}
      <InfoButton term={term} />
    </View>
  );
}

export interface FuelDetailProps {
  items: readonly FuelItem[];
  /** Only on a sheet: closes it before another screen opens, or it would stay on top. */
  onLeave?: () => void;
}

/** What each icon of the card means: when, what, how much and a plate that brings it. */
export function FuelDetail({ items, onLeave }: FuelDetailProps) {
  const profile = useNutritionProfile();
  // A sheet is `surface` too: without a card to see, the rows line up with its title.
  const list = onLeave ? styles.flush : undefined;
  const fillIn = () => {
    onLeave?.();
    router.push('/settings/nutrition');
  };
  return (
    <View style={styles.root}>
      <List inset={space.lg + ICON + space.md} style={list}>
        {items.map((item) => (
          <FuelRow key={`${item.phase}-${item.icon}`} item={item} />
        ))}
      </List>
      {profile.data === null ? (
        <List style={list}>
          <ListRow title="Alergias y dieta" value="Sin rellenar" onPress={fillIn} />
        </List>
      ) : null}
      {profile.data === undefined && profile.error ? (
        <ErrorNotice message="No se han podido comprobar tus alergias." onRetry={() => void profile.refetch()} />
      ) : null}
      <Text variant="caption" color="textMuted">
        {`${LABEL_NOTE} ${FUELING_DISCLAIMER}`}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: space.lg },
  flush: { marginHorizontal: -space.lg, borderRadius: 0 },
  explained: { flexDirection: 'row', alignItems: 'center', paddingRight: space.lg },
  fill: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md },
  body: { flex: 1, gap: 2 },
});
