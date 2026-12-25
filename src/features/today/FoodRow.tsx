import { router } from 'expo-router';

import { useAuth } from '@/data/context';
import { useMealPlan, useNutrition } from '@/data/queries';
import { startOfWeek } from '@/domain/dates';
import { fitPlan, recipeById } from '@/domain/menuPlan';
import { mealLabel } from '@/domain/labels';
import { RECIPES } from '@/domain/recipes';
import { MENU_SLOTS, type ISODate } from '@/domain/types';
import { nextMenuMeal } from '@/features/food/foodModel';
import { isWaiting, useQueuedMeals } from '@/features/meal/mealQueue';
import { dayTotals, defaultSlot } from '@/features/nutrition/nutritionModel';
import { carbsLeft, dayLine } from '@/features/nutrition/targetCopy';
import { useFuel } from '@/features/nutrition/useFuel';
import { List, ListRow } from '@/ui';

/** Hoy: the day's food in one row. What needs the athlete, else the next dish of the menu, else the carbs left. */
export function FoodRow({ today }: { today: ISODate }) {
  const { session } = useAuth();
  const logs = useNutrition({ from: today, to: today }).data ?? [];
  const plan = useMealPlan(startOfWeek(today)).data;
  const fuel = useFuel({ from: today, to: today });
  const queued = useQueuedMeals(session?.userId);
  const target = fuel.ready ? fuel.needOf(today).target : null;
  const totals = dayTotals(logs);

  const review = queued.filter((m) => m.blocked).length + logs.filter((l) => l.needsReview).length;
  const waiting = queued.filter((m) => !m.blocked);
  const slot = MENU_SLOTS.find((s) => s === defaultSlot(new Date().getHours())) ?? 'breakfast';
  const next = nextMenuMeal(plan && fuel.ready ? fitPlan(plan, RECIPES, fuel.profile) : null, today, slot, logs);
  const dish = next ? recipeById(RECIPES, next.recipeId) : null;

  const detail = (): string | undefined => {
    if (review > 0) return `${review} por revisar`;
    if (waiting.length > 0) return waiting.every(isWaiting) ? 'Foto en espera' : 'Analizando la foto';
    if (next && dish) return `${mealLabel(next.slot)}: ${dish.title}`;
    return carbsLeft(totals, target) ?? undefined;
  };

  return (
    <List>
      <ListRow title="Comidas" subtitle={[dayLine(totals, target), detail()].filter(Boolean).join('\n') || undefined} onPress={() => router.push('/nutrition')} />
    </List>
  );
}
