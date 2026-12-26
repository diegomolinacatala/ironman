/** Words and lookups of recipes, the menu and the shopping list (pure). */
import { formatDayShort } from '@/domain/dates';
import { FOODS, type FoodId } from '@/domain/foods';
import { foldText, foodOf, recipeMacros } from '@/domain/recipeMatch';
import type { Recipe } from '@/domain/recipeTypes';
import { MENU_SLOTS, type ISODate, type MealPlan, type MenuMeal, type MenuSlot, type NutritionDraft, type NutritionLog } from '@/domain/types';

/** Allergens come from ordinary products: only the package knows what its brand adds. */
export const LABEL_NOTE = 'Si tienes alergia, comprueba siempre la etiqueta: cada marca puede llevar ingredientes o trazas distintas.';

const int = (n: number): string => Math.round(n).toLocaleString('es-ES');

/** «620 kcal · 90 g hidratos · 25 min» */
export function recipeLine(recipe: Recipe<FoodId>, portion = 1): string {
  const { kcal, carbsG } = recipeMacros(recipe, portion);
  return `${int(kcal)} kcal · ${carbsG} g hidratos · ${recipe.minutes} min`;
}

const FRACTION: Readonly<Record<string, string>> = { '0.25': '¼', '0.5': '½', '0.75': '¾' };

/** «1», «1 ½», «¾» rations. */
export function portionText(portion: number): string {
  const whole = Math.floor(portion);
  const part = FRACTION[String(portion - whole)];
  if (!part) return String(whole);
  return whole > 0 ? `${whole} ${part}` : part;
}

/** «120 g», «2 huevos»; spices and salt have no amount worth weighing. */
export function ingredientAmount(id: FoodId, grams: number): string {
  const food = foodOf(id);
  if (food.staple && grams < 5) return 'Al gusto';
  if (food.unit) {
    const units = Math.round((grams / food.unit.grams) * 2) / 2;
    if (units >= 0.5) return `${portionText(units)} ${units <= 1 ? food.unit.one : food.unit.many}`;
  }
  return food.liquid ? `${Math.round(grams)} ml` : `${Math.round(grams)} g`;
}

export const foodName = (id: FoodId): string => FOODS[id].name;

/** Recipes whose title or ingredients contain every typed word. */
export function searchRecipes(recipes: readonly Recipe<FoodId>[], query: string): Recipe<FoodId>[] {
  const wanted = foldText(query).split(/\s+/).filter(Boolean);
  if (wanted.length === 0) return [...recipes];
  return recipes.filter((r) => {
    const text = foldText([r.title, ...r.ingredients.map((i) => foodName(i.food))].join(' '));
    return wanted.every((w) => text.includes(w));
  });
}

/** The dish as a logged meal. */
export function recipeDraft(recipe: Recipe<FoodId>, portion: number, date: ISODate, meal: MenuSlot): NutritionDraft {
  return { date, meal, description: recipe.title, ...recipeMacros(recipe, portion), recipeId: recipe.id };
}

export const isEaten = (meal: Pick<MenuMeal, 'date' | 'slot' | 'recipeId'>, logs: readonly NutritionLog[]): boolean =>
  logs.some((l) => l.date === meal.date && l.meal === meal.slot && l.recipeId === meal.recipeId);

/** The next dish of the day's menu from `slot` on, not eaten yet nor replaced by another meal. */
export function nextMenuMeal(plan: MealPlan | null | undefined, date: ISODate, slot: MenuSlot, logs: readonly NutritionLog[]): MenuMeal | null {
  const from = MENU_SLOTS.indexOf(slot);
  const meals = plan?.meals.filter((m) => m.date === date && MENU_SLOTS.indexOf(m.slot) >= from) ?? [];
  return meals.find((m) => !logs.some((l) => l.date === date && l.meal === m.slot)) ?? null;
}

/** «mié 16 y jue 17» */
export function daysText(days: readonly ISODate[]): string {
  const names = days.map(formatDayShort);
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}` : (names[0] ?? '');
}
