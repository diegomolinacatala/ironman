/**
 * The weekly menu and its shopping list, by rules: no AI, no quota, the same
 * answer for the same week. Portions follow each day's training.
 */
import { addDays, daysInRange } from './dates';
import type { FoodId } from './foods';
import type { DayTarget } from './nutritionTargets';
import { canEat, foodOf, rankRecipes, recipeMacros, type Affinity, type Macros } from './recipeMatch';
import { SHOP_SECTIONS, type Food, type Recipe, type ShopSection } from './recipeTypes';
import { MENU_SLOTS, type FuelLevel, type ISODate, type MealPlan, type MenuMeal, type MenuSlot, type NutritionProfile } from './types';

/** Share of the day's kcal in each meal. */
const SLOT_SHARE: Readonly<Record<MenuSlot, number>> = { breakfast: 0.24, lunch: 0.34, snack: 0.14, dinner: 0.28 };
const PORTION_MIN = 0.75;
const PORTION_MAX = 2;
/** Breakfasts and snacks repeat in real life; lunches and dinners should not. */
const MAX_REPEATS: Readonly<Record<MenuSlot, number>> = { breakfast: 3, snack: 3, lunch: 1, dinner: 1 };

/** Fuel level and target of each day; the target is null without a weight. */
export interface DayNeed {
  level: FuelLevel;
  target: DayTarget | null;
}
export type NeedOf = (date: ISODate) => DayNeed;

export interface MenuInput {
  weekStart: ISODate;
  /** First day to fill (today for the current week): what is past is not planned. */
  from: ISODate;
  recipes: readonly Recipe<FoodId>[];
  profile: NutritionProfile;
  affinity: Affinity;
  needOf: NeedOf;
  /** Another menu for the same week: 1, 2… move down the ranking. */
  variant?: number;
}

function portionFor(recipe: Recipe<FoodId>, slot: MenuSlot, target: DayTarget | null): number {
  if (!target) return 1;
  const wanted = ((target.kcal.min + target.kcal.max) / 2) * SLOT_SHARE[slot];
  const raw = wanted / Math.max(1, recipeMacros(recipe).kcal);
  return Math.min(PORTION_MAX, Math.max(PORTION_MIN, Math.round(raw * 4) / 4));
}

/** The food that gives a plate its character: the non-staple with most protein. */
function mainFood(recipe: Recipe<FoodId>): FoodId | null {
  let best: { id: FoodId; protein: number } | null = null;
  for (const { food, grams } of recipe.ingredients) {
    const protein = foodOf(food).per100[2] * grams;
    if (!foodOf(food).staple && (!best || protein > best.protein)) best = { id: food, protein };
  }
  return best?.id ?? null;
}

const weekDays = (weekStart: ISODate): ISODate[] => daysInRange({ from: weekStart, to: addDays(weekStart, 6) });

/**
 * Best-ranked recipe of each slot, avoiding repeats and the main food of the
 * neighbouring plates. With few suitable recipes it repeats; with none, the slot stays empty.
 */
export function buildMenu(input: MenuInput): MealPlan {
  const { weekStart, from, recipes, profile, affinity, needOf, variant = 0 } = input;
  const meals: MenuMeal[] = [];
  const levels: MealPlan['levels'] = {};
  const used = new Map<string, number>();
  let recentMains: (FoodId | null)[] = [];
  for (const [dayIndex, date] of weekDays(weekStart).entries()) {
    if (date < from) continue;
    const need = needOf(date);
    levels[date] = need.level;
    for (const slot of MENU_SLOTS) {
      const ranked = rankRecipes({ recipes, profile, slot, affinity, level: need.level });
      if (ranked.length === 0) continue;
      // Each day starts a little further down the list, so the week is not its first five recipes.
      const shift = (dayIndex + variant * 3) % ranked.length;
      const penalty = (r: Recipe<FoodId>, i: number): number => {
        const times = used.get(r.id) ?? 0;
        const main = slot === 'lunch' || slot === 'dinner' ? mainFood(r) : null;
        const position = (i - shift + ranked.length) % ranked.length;
        return (times >= MAX_REPEATS[slot] ? 100 * times : times * 4) + (main && recentMains.includes(main) ? 20 : 0) + position;
      };
      const recipe = ranked.map((r, i) => ({ r, p: penalty(r, i) })).reduce((a, b) => (b.p < a.p ? b : a)).r;
      used.set(recipe.id, (used.get(recipe.id) ?? 0) + 1);
      if (slot === 'lunch' || slot === 'dinner') recentMains = [...recentMains, mainFood(recipe)].slice(-2);
      meals.push({ date, slot, recipeId: recipe.id, portion: portionFor(recipe, slot, need.target) });
    }
  }
  return { weekStart, meals, levels, bought: {} };
}

export function recipeById(recipes: readonly Recipe<FoodId>[], id: string): Recipe<FoodId> | null {
  return recipes.find((r) => r.id === id) ?? null;
}

/**
 * What was bought covered the old menu: a food the new one needs more of goes back to the list.
 * Compared from `from` on, because what is past has been eaten.
 */
function keepBought(before: MealPlan, after: MealPlan, recipes: readonly Recipe<FoodId>[], from: ISODate): MealPlan {
  const needs = (plan: MealPlan) => new Map(shoppingList(plan, recipes, from, 1).flatMap((g) => g.items.map((i) => [i.food as string, i.grams])));
  const [old, now] = [needs(before), needs(after)];
  return { ...after, bought: Object.fromEntries(Object.entries(after.bought).filter(([food]) => (now.get(food) ?? 0) <= (old.get(food) ?? 0))) };
}

export interface SwapInput {
  meal: Pick<MenuMeal, 'date' | 'slot'>;
  recipe: Recipe<FoodId>;
  need: DayNeed;
  recipes: readonly Recipe<FoodId>[];
  today: ISODate;
}

export function swapMeal(plan: MealPlan, { meal, recipe, need, recipes, today }: SwapInput): MealPlan {
  const next: MenuMeal = { date: meal.date, slot: meal.slot, recipeId: recipe.id, portion: portionFor(recipe, meal.slot, need.target) };
  return keepBought(plan, { ...plan, meals: plan.meals.map((m) => (m.date === meal.date && m.slot === meal.slot ? next : m)) }, recipes, today);
}

/** Below this change of a day's kcal the menu is still good: a kilo more or less is not worth a notice. */
const KCAL_DRIFT = 0.12;

/** Days from `today` whose training, or the athlete's weight, no longer asks for what the menu was planned for. */
export function outdatedDays(plan: MealPlan, today: ISODate, recipes: readonly Recipe<FoodId>[], needOf: NeedOf): ISODate[] {
  return Object.keys(plan.levels)
    .filter((date) => {
      const meals = plan.meals.filter((m) => m.date === date);
      if (date < today || meals.length === 0) return false;
      const { level, target } = needOf(date);
      if (level !== plan.levels[date]) return true;
      const wanted = meals.map((m) => {
        const recipe = recipeById(recipes, m.recipeId);
        return recipe ? { ...m, portion: portionFor(recipe, m.slot, target) } : m;
      });
      const planned = menuDayMacros(meals, recipes).kcal;
      return Math.abs(menuDayMacros(wanted, recipes).kcal - planned) > planned * KCAL_DRIFT;
    })
    .sort();
}

/** Dishes planned before the athlete changed their allergies, diet or dislikes, and recipes that are gone. */
export function unfitMeals(plan: MealPlan, today: ISODate, recipes: readonly Recipe<FoodId>[], profile: NutritionProfile): MenuMeal[] {
  return plan.meals.filter((m) => {
    const recipe = recipeById(recipes, m.recipeId);
    return m.date >= today && (!recipe || !canEat(recipe, profile));
  });
}

/** The plan without those dishes: they are never shown, bought or suggested. */
export function fitPlan(plan: MealPlan, recipes: readonly Recipe<FoodId>[], profile: NutritionProfile): MealPlan {
  const unfit = unfitMeals(plan, '', recipes, profile);
  return unfit.length === 0 ? plan : { ...plan, meals: plan.meals.filter((m) => !unfit.includes(m)) };
}

export interface AdjustInput {
  today: ISODate;
  recipes: readonly Recipe<FoodId>[];
  profile: NutritionProfile;
  affinity: Affinity;
  needOf: NeedOf;
}

/** Same dishes with new portions where the training changed, and another dish where one no longer fits the athlete. */
export function adjustMenu(plan: MealPlan, { today, recipes, profile, affinity, needOf }: AdjustInput): MealPlan {
  const days = outdatedDays(plan, today, recipes, needOf);
  const unfit = unfitMeals(plan, today, recipes, profile);
  const levels = { ...plan.levels };
  days.forEach((date) => (levels[date] = needOf(date).level));
  const used = new Set(plan.meals.map((m) => m.recipeId));
  const meals = plan.meals.flatMap((m) => {
    const need = needOf(m.date);
    let recipe = recipeById(recipes, m.recipeId);
    if (unfit.includes(m)) {
      const ranked = rankRecipes({ recipes, profile, slot: m.slot, affinity, level: need.level });
      recipe = ranked.find((r) => !used.has(r.id)) ?? ranked[0] ?? null;
      if (!recipe) return [];
      used.add(recipe.id);
    } else if (!recipe || !days.includes(m.date)) return [m];
    return [{ ...m, recipeId: recipe.id, portion: portionFor(recipe, m.slot, need.target) }];
  });
  return keepBought(plan, { ...plan, levels, meals }, recipes, today);
}

/** What the day's menu adds up to. */
export function menuDayMacros(meals: readonly MenuMeal[], recipes: readonly Recipe<FoodId>[]): Macros {
  const total: Macros = { kcal: 0, carbsG: 0, proteinG: 0, fatG: 0 };
  for (const meal of meals) {
    const recipe = recipeById(recipes, meal.recipeId);
    if (!recipe) continue;
    const m = recipeMacros(recipe, meal.portion);
    total.kcal += m.kcal;
    total.carbsG += m.carbsG;
    total.proteinG += m.proteinG;
    total.fatG += m.fatG;
  }
  return total;
}

export interface ShoppingItem {
  food: FoodId;
  name: string;
  grams: number;
  amount: string;
  bought: boolean;
}

export interface ShoppingGroup {
  section: ShopSection | 'staples';
  items: ShoppingItem[];
}

export const SHOP_SECTION_LABEL: Readonly<Record<ShoppingGroup['section'], string>> = {
  produce: 'Fruta y verdura',
  meat: 'Carne',
  fish: 'Pescado',
  dairy: 'Huevos y lácteos',
  bakery: 'Pan',
  pantry: 'Despensa',
  frozen: 'Congelados',
  drinks: 'Bebidas',
  staples: 'Básicos de casa',
};

const decimal = (n: number): string => String(Math.round(n * 10) / 10).replace('.', ',');

/** «3 plátanos», «250 g», «1,2 l»: rounded up, so nothing runs short. */
export function foodAmount(food: Food, grams: number): string {
  if (food.unit) {
    const n = Math.max(1, Math.ceil(grams / food.unit.grams - 0.05));
    return `${n} ${n === 1 ? food.unit.one : food.unit.many}`;
  }
  const rounded = Math.ceil(grams / 10) * 10;
  const [small, big] = food.liquid ? ['ml', 'l'] : ['g', 'kg'];
  return rounded >= 1000 ? `${decimal(Math.ceil(rounded / 100) / 10)} ${big}` : `${rounded} ${small}`;
}

/** Everything the menu needs from `from` on, for the people at home, by supermarket section. */
export function shoppingList(plan: MealPlan, recipes: readonly Recipe<FoodId>[], from: ISODate, servings: number): ShoppingGroup[] {
  const grams = new Map<FoodId, number>();
  for (const meal of plan.meals) {
    if (meal.date < from) continue;
    recipeById(recipes, meal.recipeId)?.ingredients.forEach((i) => grams.set(i.food, (grams.get(i.food) ?? 0) + i.grams * meal.portion * servings));
  }
  const items = [...grams].map(([id, total]) => {
    const food = foodOf(id);
    const needed = Math.round(total);
    return {
      group: food.staple ? ('staples' as const) : food.section,
      item: { food: id, name: food.name, grams: needed, amount: food.staple ? '' : foodAmount(food, needed), bought: (plan.bought[id] ?? 0) >= needed },
    };
  });
  return [...SHOP_SECTIONS, 'staples' as const]
    .map((section) => ({
      section,
      items: items.filter((i) => i.group === section).map((i) => i.item).sort((a, b) => a.name.localeCompare(b.name, 'es')),
    }))
    .filter((g) => g.items.length > 0);
}

export function toggleBought(plan: MealPlan, item: Pick<ShoppingItem, 'food' | 'grams' | 'bought'>): MealPlan {
  const { [item.food]: _gone, ...rest } = plan.bought;
  return { ...plan, bought: item.bought ? rest : { ...rest, [item.food]: item.grams } };
}

/** Plain text to paste in a chat: what is still to buy. */
export function shoppingText(groups: readonly ShoppingGroup[]): string {
  return groups
    .map((g) => ({ ...g, items: g.items.filter((i) => !i.bought) }))
    .filter((g) => g.items.length > 0)
    .map((g) => [SHOP_SECTION_LABEL[g.section], ...g.items.map((i) => (i.amount ? `- ${i.name}: ${i.amount}` : `- ${i.name}`))].join('\n'))
    .join('\n\n');
}
