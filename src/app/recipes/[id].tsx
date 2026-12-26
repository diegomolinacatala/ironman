import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useNutritionProfile } from '@/data/queries';
import { isISODate } from '@/domain/dates';
import { allergenLabel } from '@/domain/labels';
import { recipeById } from '@/domain/menuPlan';
import { RECIPES } from '@/domain/recipes';
import { DEFAULT_NUTRITION_PROFILE, canEat, recipeAllergens, recipeMacros } from '@/domain/recipeMatch';
import type { FoodId } from '@/domain/foods';
import type { Recipe } from '@/domain/recipeTypes';
import { MENU_SLOTS, type MenuSlot } from '@/domain/types';
import { LABEL_NOTE, foodName, ingredientAmount, portionText } from '@/features/food/foodModel';
import { useEatRecipe } from '@/features/food/useEatRecipe';
import { defaultSlot } from '@/features/nutrition/nutritionModel';
import { useToday } from '@/lib/useToday';
import { Button, EmptyState, ErrorNotice, List, ListRow, Metric, Screen, Section, Stepper, Text, space } from '@/ui';

const PORTION_STEP = 0.25;
const PORTION_MIN = 0.25;
const PORTION_MAX = 4;

const parsePortion = (value: string | undefined): number => {
  const n = Number(value);
  return n >= PORTION_MIN && n <= PORTION_MAX ? Math.round(n / PORTION_STEP) * PORTION_STEP : 1;
};

export default function RecipeScreen() {
  const params = useLocalSearchParams<{ id: string; date?: string; slot?: string; portion?: string }>();
  const recipe = recipeById(RECIPES, params.id);
  if (!recipe) {
    return (
      <Screen inSheet>
        <EmptyState title="Esa receta ya no está." action={<Button label="Recetas" variant="secondary" onPress={() => router.replace('/recipes')} />} />
      </Screen>
    );
  }
  return <RecipeDetail key={recipe.id} recipe={recipe} date={params.date} slot={params.slot} portion={parsePortion(params.portion)} />;
}

/** The moment asked for, or the one of the clock if the dish suits it, or the dish's own. */
function slotFor(recipe: Recipe<FoodId>, asked: string | undefined): MenuSlot {
  const slot = MENU_SLOTS.find((s) => s === asked);
  if (slot) return slot;
  const now = defaultSlot(new Date().getHours());
  return recipe.slots.find((s) => s === now) ?? recipe.slots[0] ?? 'lunch';
}

function RecipeDetail({ recipe, date, slot, portion: initial }: { recipe: Recipe<FoodId>; date?: string; slot?: string; portion: number }) {
  const today = useToday();
  const query = useNutritionProfile();
  const profile = query.data ?? DEFAULT_NUTRITION_PROFILE;
  const [portion, setPortion] = useState(initial);
  const { eat, saving, error } = useEatRecipe();
  const macros = recipeMacros(recipe, portion);
  const allergens = recipeAllergens(recipe);
  const day = date && isISODate(date) ? date : today;
  // What has not been eaten yet cannot be logged.
  const future = day > today;

  const onEat = async () => {
    if (await eat(recipe, portion, day, slotFor(recipe, slot))) router.back();
  };

  return (
    <Screen
      inSheet
      footer={
        future ? undefined : (
          <View style={styles.footer}>
            {error ? <ErrorNotice message={error} /> : null}
            <Button label="Comido" size="lg" fullWidth loading={saving} disabled={query.data === undefined} onPress={() => void onEat()} />
          </View>
        )
      }>
      <Stack.Screen options={{ title: 'Receta' }} />
      <View style={styles.head}>
        <Text variant="title" accessibilityRole="header">
          {recipe.title}
        </Text>
        <Text variant="callout" color="textMuted">
          {`${recipe.minutes} min`}
        </Text>
      </View>
      {query.data === undefined && query.error ? <ErrorNotice message="No se han podido comprobar tus alergias." onRetry={() => void query.refetch()} /> : null}
      {canEat(recipe, profile) ? null : <ErrorNotice message="No encaja con tu dieta, tus alergias o lo que no comes." />}
      <View style={styles.metrics}>
        <Metric value={macros.kcal.toLocaleString('es-ES')} unit="kcal" label="Energía" size="small" />
        <Metric value={macros.carbsG} unit="g" label="Hidratos" size="small" />
        <Metric value={macros.proteinG} unit="g" label="Proteína" size="small" />
        <Metric value={macros.fatG} unit="g" label="Grasa" size="small" info="macros" />
      </View>
      <Section title="Ingredientes">
        <Stepper label="Raciones" value={portion} step={PORTION_STEP} min={PORTION_MIN} max={PORTION_MAX} format={portionText} onChange={setPortion} />
        <List>
          {recipe.ingredients.map((i) => (
            <ListRow key={i.food} title={foodName(i.food)} value={ingredientAmount(i.food, i.grams * portion)} />
          ))}
        </List>
      </Section>
      <Section title="Preparación">
        <View style={styles.steps}>
          {recipe.steps.map((step, i) => (
            <View key={step} style={styles.step}>
              <Text variant="bodyStrong" style={styles.number}>
                {i + 1}
              </Text>
              <Text variant="body" style={styles.flex}>
                {step}
              </Text>
            </View>
          ))}
        </View>
      </Section>
      <Section title="Alérgenos">
        <Text variant="callout">{allergens.length > 0 ? allergens.map(allergenLabel).join(', ') : 'Ninguno de los 14 de declaración obligatoria.'}</Text>
        <Text variant="caption" color="textMuted">
          {LABEL_NOTE}
        </Text>
      </Section>
    </Screen>
  );
}

const styles = StyleSheet.create({
  footer: { gap: space.sm },
  head: { gap: space.xs },
  metrics: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xl },
  steps: { gap: space.md },
  step: { flexDirection: 'row', gap: space.md },
  number: { width: 20, fontVariant: ['tabular-nums'] },
  flex: { flex: 1 },
});
