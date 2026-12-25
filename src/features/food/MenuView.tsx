import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useMealPlan, useSaveMealPlan } from '@/data/queries';
import { addDays, formatDayLabel, formatWeekRange, maxDate, startOfWeek } from '@/domain/dates';
import { mealLabel } from '@/domain/labels';
import { adjustMenu, buildMenu, fitPlan, menuDayMacros, outdatedDays, recipeById, swapMeal, unfitMeals } from '@/domain/menuPlan';
import { FUEL_LEVEL_LABEL } from '@/domain/nutritionTargets';
import { RECIPES } from '@/domain/recipes';
import { rankRecipes } from '@/domain/recipeMatch';
import type { ISODate, MealPlan, MenuMeal } from '@/domain/types';
import { useTabBottomPadding } from '@/features/accessory/useTabBottomPadding';
import { confirmAction } from '@/features/coach/confirm';
import { PlanViewSwitch } from '@/features/week/PlanViewSwitch';
import { weekRangeLabel } from '@/features/week/weekBar';
import { errorMessage } from '@/lib/logger';
import { useToday } from '@/lib/useToday';
import { Button, EmptyState, ErrorNotice, Icon, IconButton, List, ListRow, Loading, Screen, Section, Sheet, Text, space, useSheetTarget, useTheme } from '@/ui';

import { daysText, isEaten, portionText, recipeLine } from './foodModel';
import { useEatRecipe } from './useEatRecipe';
import { useFoodPlan, type FoodPlan } from './useFoodPlan';

const SWAPS_SHOWN = 6;

/** Plan → Comidas: the week's menu, from training, habits and what the athlete eats. Nothing until they ask for it. */
export function MenuView() {
  const bottomPadding = useTabBottomPadding();
  const { colors } = useTheme();
  const [offset, setOffset] = useState<0 | 1>(0);
  // Seven days of either week: the range covers both, so changing week does not reload the training.
  const thisWeek = startOfWeek(useToday());
  const food = useFoodPlan({ from: thisWeek, to: addDays(thisWeek, 13) });
  const weekStart = addDays(thisWeek, offset * 7);
  const query = useMealPlan(weekStart);
  const save = useSaveMealPlan();
  const { eat, saving: eating, error: eatError } = useEatRecipe();
  const sheet = useSheetTarget<MenuMeal>();
  const [variant, setVariant] = useState(0);
  const { today, needOf } = food;
  const stored = query.data ?? null;
  // A dish that stopped being safe for the athlete disappears at once, before they tap anything.
  const plan = stored && food.ready ? fitPlan(stored, RECIPES, food.profile) : null;
  const from = maxDate(today, weekStart);
  const changed = plan ? outdatedDays(plan, today, RECIPES, needOf) : [];
  const unfit = stored && food.ready ? unfitMeals(stored, today, RECIPES, food.profile).length : 0;
  const loadError = query.error ?? food.error;
  const loaded = query.data !== undefined && food.ready;

  const menu = (next: number) => buildMenu({ weekStart, from, recipes: RECIPES, profile: food.profile, affinity: food.affinity, needOf, variant: next });
  const build = (next: number) => {
    setVariant(next);
    save.mutate(menu(next));
  };
  const rebuild = async () => {
    const ok = await confirmAction({ title: '¿Otro menú?', message: 'Cambia los platos y vacía la compra marcada.', confirmLabel: 'Cambiar' });
    if (!ok) return;
    const dishes = (p: MealPlan | null) => p?.meals.filter((m) => m.date >= from).map((m) => m.recipeId).join();
    let next = variant + 1;
    // After reopening the screen the count starts again: skip the menu already on it.
    while (next < variant + 10 && dishes(menu(next)) === dishes(stored)) next += 1;
    build(next);
  };

  return (
    <Screen
      title="Plan"
      onRefresh={() => {
        void query.refetch();
        food.refetch();
      }}
      refreshing={query.isRefetching}
      contentStyle={bottomPadding != null ? { paddingBottom: bottomPadding } : undefined}>
      <PlanViewSwitch value="meals" />
      <View style={styles.week}>
        <IconButton icon="chevronLeft" accessibilityLabel="Esta semana" disabled={offset === 0} onPress={() => setOffset(0)} size={44} />
        <Text variant="title" accessibilityRole="header" accessibilityLiveRegion="polite">
          {weekRangeLabel(formatWeekRange(weekStart))}
        </Text>
        <IconButton icon="chevronRight" accessibilityLabel="La semana que viene" disabled={offset === 1} onPress={() => setOffset(1)} size={44} />
      </View>
      {loadError && !loaded ? (
        <ErrorNotice
          message={errorMessage(loadError, 'No se ha podido cargar el menú.')}
          onRetry={() => {
            void query.refetch();
            food.refetch();
          }}
        />
      ) : null}
      {!loaded && !loadError ? <Loading label="Cargando el menú" /> : null}
      {save.error ? <ErrorNotice message={errorMessage(save.error, 'No se ha podido guardar el menú.')} /> : null}
      {eatError ? <ErrorNotice message={eatError} /> : null}
      {loaded && !plan ? <NoMenu hasProfile={food.hasProfile} busy={save.isPending} onBuild={() => build(0)} /> : null}
      {plan && loaded ? (
        <>
          <View style={styles.actions}>
            <Button label="Compra" icon="list" onPress={() => router.push(`/shopping?week=${weekStart}`)} />
            <Button label="Recetas" variant="secondary" onPress={() => router.push('/recipes')} />
            <Button label="Otro menú" variant="ghost" onPress={() => void rebuild()} />
          </View>
          {changed.length > 0 || unfit > 0 ? (
            <View style={styles.notice}>
              <Text variant="callout" style={styles.flex}>
                {[
                  changed.length > 0 ? `Tu objetivo ha cambiado: ${daysText(changed)}.` : null,
                  unfit > 0 ? `${unfit === 1 ? 'Un plato ya no encaja' : `${unfit} platos ya no encajan`} contigo.` : null,
                ]
                  .filter(Boolean)
                  .join(' ')}
              </Text>
              <Button label="Ajustar" variant="secondary" size="sm" onPress={() => stored && save.mutate(adjustMenu(stored, { today, recipes: RECIPES, profile: food.profile, affinity: food.affinity, needOf }))} />
            </View>
          ) : null}
          {food.profile.weightKg === null ? (
            <List>
              <ListRow title="Raciones a tu medida" value="Falta tu peso" onPress={() => router.push('/settings/nutrition')} />
            </List>
          ) : null}
          {menuDays(plan, today).map((date) => (
            <MenuDay key={date} date={date} plan={plan} food={food} tint={colors.success} onOpen={sheet.open} />
          ))}
          {menuDays(plan, today).length === 0 ? <NoMenu hasProfile busy={save.isPending} onBuild={() => build(0)} /> : null}
        </>
      ) : null}
      {plan && sheet.value ? (
        <MealSheet
          key={sheet.key}
          meal={sheet.value}
          visible={sheet.visible}
          onClose={sheet.close}
          food={food}
          eating={eating}
          onEat={(meal) => {
            const recipe = recipeById(RECIPES, meal.recipeId);
            if (recipe) void eat(recipe, meal.portion, meal.date, meal.slot).then((ok) => ok && sheet.close());
          }}
          onSwap={(meal, id) => {
            const recipe = recipeById(RECIPES, id);
            // On the stored menu: the dishes hidden by an allergy must still be there for «Ajustar».
            if (recipe && stored) save.mutate(swapMeal(stored, { meal, recipe, need: needOf(meal.date), recipes: RECIPES, today }));
            sheet.close();
          }}
        />
      ) : null}
    </Screen>
  );
}

/** Days of the menu still to come (today included). */
function menuDays(plan: MealPlan, today: ISODate): ISODate[] {
  return [...new Set(plan.meals.map((m) => m.date))].filter((d) => d >= today).sort();
}

function NoMenu({ hasProfile, busy, onBuild }: { hasProfile: boolean; busy: boolean; onBuild: () => void }) {
  // Allergies first: a menu is never proposed without having asked.
  return hasProfile ? (
    <EmptyState title="Sin menú." action={<Button label="Preparar" loading={busy} onPress={onBuild} />} />
  ) : (
    <EmptyState title="Falta tu dieta y tus alergias." action={<Button label="Rellenar" onPress={() => router.push('/settings/nutrition')} />} />
  );
}

function MenuDay({ date, plan, food, tint, onOpen }: { date: ISODate; plan: MealPlan; food: FoodPlan; tint: string; onOpen: (meal: MenuMeal) => void }) {
  const meals = plan.meals.filter((m) => m.date === date);
  const level = plan.levels[date];
  const { kcal, carbsG } = menuDayMacros(meals, RECIPES);
  return (
    <Section title={formatDayLabel(date, food.today)}>
      <Text variant="caption" color="textMuted">
        {[level ? FUEL_LEVEL_LABEL[level] : null, `${kcal.toLocaleString('es-ES')} kcal`, `${carbsG} g hidratos`].filter(Boolean).join(' · ')}
      </Text>
      <List>
        {meals.map((meal) => {
          const recipe = recipeById(RECIPES, meal.recipeId);
          if (!recipe) return null;
          return (
            <ListRow
              key={meal.slot}
              title={recipe.title}
              subtitle={[mealLabel(meal.slot), recipeLine(recipe, meal.portion), isEaten(meal, food.logs) ? 'comido' : null].filter(Boolean).join(' · ')}
              right={isEaten(meal, food.logs) ? <Icon name="checkCircle" size={22} color={tint} /> : undefined}
              onPress={() => onOpen(meal)}
            />
          );
        })}
      </List>
    </Section>
  );
}

interface MealSheetProps {
  meal: MenuMeal;
  visible: boolean;
  onClose: () => void;
  food: FoodPlan;
  eating: boolean;
  onEat: (meal: MenuMeal) => void;
  onSwap: (meal: MenuMeal, recipeId: string) => void;
}

function MealSheet({ meal, visible, onClose, food, eating, onEat, onSwap }: MealSheetProps) {
  const recipe = recipeById(RECIPES, meal.recipeId);
  if (!recipe) return null;
  const { level } = food.needOf(meal.date);
  const others = rankRecipes({ recipes: RECIPES, profile: food.profile, slot: meal.slot, affinity: food.affinity, level })
    .filter((r) => r.id !== meal.recipeId)
    .slice(0, SWAPS_SHOWN);
  const open = () => {
    onClose();
    router.push(`/recipes/${recipe.id}?date=${meal.date}&slot=${meal.slot}&portion=${meal.portion}`);
  };
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={recipe.title}
      overline={`${mealLabel(meal.slot)} · ${portionText(meal.portion)} ${meal.portion > 1 ? 'raciones' : 'ración'}`}
      footer={
        <View style={styles.sheetFooter}>
          {/* What has not been eaten yet cannot be logged. */}
          {meal.date <= food.today && !isEaten(meal, food.logs) ? <Button label="Comido" size="lg" fullWidth loading={eating} onPress={() => onEat(meal)} /> : null}
          <Button label="Ver receta" variant="secondary" size="lg" fullWidth onPress={open} />
        </View>
      }>
      {others.length > 0 ? (
        <Section title="Cambiar por">
          <List>
            {others.map((r) => (
              <ListRow key={r.id} title={r.title} subtitle={recipeLine(r)} showChevron={false} onPress={() => onSwap(meal, r.id)} />
            ))}
          </List>
        </Section>
      ) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  week: { flexDirection: 'row', alignItems: 'center', gap: space.xs, marginLeft: -space.sm },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  notice: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  sheetFooter: { gap: space.sm },
  flex: { flex: 1 },
});
