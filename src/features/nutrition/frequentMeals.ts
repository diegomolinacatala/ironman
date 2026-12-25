/** «Lo de siempre»: meals logged again and again, to repeat with one tap (and no AI). Pure. */
import { foldText, words } from '@/domain/recipeMatch';
import type { MealSlot, NutritionDraft, NutritionLog } from '@/domain/types';

export const FREQUENT_DAYS = 45;
const MIN_TIMES = 2;
const MAX_SHOWN = 4;

/** «Tostada de tomate» and «Tostadas con tomate» are the same meal: the AI never words it twice alike. */
const mealKey = (text: string): string => words(text).filter((w) => w !== 'con').sort().join(' ') || foldText(text);

export interface FrequentMeal {
  /** The latest time it was logged: its words and numbers are the ones repeated. */
  log: NutritionLog;
  times: number;
}

/** Most repeated meals of `slot`, at least twice; not those already logged today in it. */
export function frequentMeals(logs: readonly NutritionLog[], slot: MealSlot, today: string): FrequentMeal[] {
  const groups = new Map<string, FrequentMeal>();
  const doneToday = new Set<string>();
  for (const log of logs) {
    if (log.meal !== slot || log.needsReview) continue;
    const key = mealKey(log.description);
    if (log.date === today) doneToday.add(key);
    const group = groups.get(key);
    const latest = !group || log.createdAt > group.log.createdAt ? log : group.log;
    groups.set(key, { log: latest, times: (group?.times ?? 0) + 1 });
  }
  return [...groups]
    .filter(([key, g]) => g.times >= MIN_TIMES && !doneToday.has(key))
    .map(([, g]) => g)
    .sort((a, b) => b.times - a.times || b.log.createdAt.localeCompare(a.log.createdAt))
    .slice(0, MAX_SHOWN);
}

/** The same meal on another day. */
export function repeatDraft(log: NutritionLog, date: string, meal: MealSlot = log.meal): NutritionDraft {
  const { description, kcal, carbsG, proteinG, fatG, recipeId } = log;
  return { date, meal, description, kcal, carbsG, proteinG, fatG, ...(recipeId ? { recipeId } : {}) };
}
