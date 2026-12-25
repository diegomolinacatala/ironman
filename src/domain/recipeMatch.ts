/**
 * Which recipes an athlete can eat, which ones resemble what they usually eat,
 * and what each one brings. Pure: allergens, diet and macros all come from the
 * ingredients, so a recipe cannot claim something its ingredients deny.
 */
import { FOODS, FUEL_FOODS, type FoodId } from './foods';
import type { Food, FoodOrigin, Recipe } from './recipeTypes';
import type { Allergen, Diet, FuelLevel, MenuSlot, NutritionLog, NutritionProfile } from './types';

export interface Macros {
  kcal: number;
  carbsG: number;
  proteinG: number;
  fatG: number;
}

export const DEFAULT_NUTRITION_PROFILE: NutritionProfile = {
  weightKg: null,
  diet: 'omnivore',
  allergens: [],
  dislikes: [],
  servings: 1,
};

const DIET_EXCLUDES: Readonly<Record<Diet, readonly FoodOrigin[]>> = {
  omnivore: [],
  pescatarian: ['meat'],
  vegetarian: ['meat', 'fish'],
  vegan: ['meat', 'fish', 'egg', 'dairy', 'animal'],
};

export const foodOf = (id: FoodId): Food => FOODS[id];

/** Lower case without accents, for comparing words. */
export function foldText(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export function recipeMacros(recipe: Recipe<FoodId>, portion = 1): Macros {
  const totals = [0, 0, 0, 0];
  recipe.ingredients.forEach(({ food, grams }) => foodOf(food).per100.forEach((v, i) => (totals[i] = (totals[i] ?? 0) + (v * grams * portion) / 100)));
  const [kcal = 0, carbsG = 0, proteinG = 0, fatG = 0] = totals.map(Math.round);
  return { kcal, carbsG, proteinG, fatG };
}

export function recipeAllergens(recipe: Recipe<FoodId>): Allergen[] {
  return [...new Set(recipe.ingredients.flatMap((i) => foodOf(i.food).allergens))];
}

/** Singular and plural of a Spanish word meet: champiñón/champiñones, tomate/tomates, nuez/nueces. */
const stem = (word: string): string => (word.length > 3 ? word.replace(/e?s$/, '').replace(/e$/, '').replace(/z$/, 'c') : word);
export const words = (text: string): string[] => foldText(text).split(/[^a-z0-9]+/).filter((w) => w.length > 2).map(stem);

/** Words that name a whole group. «Gluten» means what carries it, not the foods called «sin gluten». */
const GROUPS: Readonly<Record<string, (food: Food) => boolean>> = {
  carne: (f) => f.origin === 'meat',
  pescado: (f) => f.allergens.includes('fish'),
  marisco: (f) => f.allergens.some((a) => a === 'crustaceans' || a === 'molluscs'),
  gluten: (f) => f.allergens.includes('gluten'),
  trigo: (f) => f.allergens.includes('gluten'),
};

/** Does what the athlete wrote name this food? Every word they wrote must be in its name or an alias. */
function namesFood(typed: string, food: Food): boolean {
  // «Sin gluten» means the same as «gluten»: what they do not want is in the rest.
  const wanted = words(typed).filter((w) => w !== 'sin');
  if (wanted.length === 0) return false;
  const group = wanted.length === 1 ? Object.keys(GROUPS).find((g) => words(g)[0] === wanted[0]) : undefined;
  if (group) return GROUPS[group]?.(food) ?? false;
  return [food.name, ...(food.aliases ?? [])].some((name) => {
    const has = new Set(words(name));
    return wanted.every((w) => has.has(w));
  });
}

export type Restrictions = Pick<NutritionProfile, 'diet' | 'allergens' | 'dislikes'>;

/** Diet, allergies and tastes against one food: the same filter for a recipe and for what is eaten on the move. */
export function canEatFood(food: Food, profile: Restrictions): boolean {
  // Labels tell them apart, people do not: whoever marks «Frutos secos» may well mean peanuts too. And they are packed
  // side by side, so «Cacahuetes» alone keeps tree nuts away as well (traces).
  const avoid = profile.allergens.some((a) => a === 'nuts' || a === 'peanuts') ? [...profile.allergens, 'nuts', 'peanuts'] : profile.allergens;
  return (
    !DIET_EXCLUDES[profile.diet].includes(food.origin) &&
    !food.allergens.some((a) => avoid.includes(a)) &&
    !profile.dislikes.some((typed) => namesFood(typed, food))
  );
}

export function canEat(recipe: Recipe<FoodId>, profile: Restrictions): boolean {
  return recipe.ingredients.every(({ food }) => canEatFood(foodOf(food), profile));
}

/** Dislikes that match no food of the catalogue: the screen says so instead of pretending to filter them. */
export function unknownDislikes(dislikes: readonly string[]): string[] {
  const foods: Food[] = [...Object.values(FOODS), ...Object.values(FUEL_FOODS)];
  return dislikes.filter((typed) => !foods.some((food) => namesFood(typed, food)));
}

/** How often each food word shows up in what the athlete logs (0–1, the most frequent word is 1). */
export type Affinity = ReadonlyMap<string, number>;

export function affinityOf(logs: readonly Pick<NutritionLog, 'description'>[]): Affinity {
  const counts = new Map<string, number>();
  logs.forEach((log) => new Set(words(log.description)).forEach((w) => counts.set(w, (counts.get(w) ?? 0) + 1)));
  const top = Math.max(1, ...counts.values());
  return new Map([...counts].map(([w, n]) => [w, n / top]));
}

/** 0–1: how much of the recipe (by its main foods) the athlete already eats. */
export function affinityScore(recipe: Recipe<FoodId>, affinity: Affinity): number {
  if (affinity.size === 0) return 0;
  const main = recipe.ingredients.map((i) => foodOf(i.food)).filter((f) => !f.staple);
  const scores = main.map((f) => Math.max(0, ...words(f.name).map((w) => affinity.get(w) ?? 0)));
  return scores.reduce((sum, s) => sum + s, 0) / Math.max(1, scores.length);
}

const CARBY_LEVELS: readonly FuelLevel[] = ['long', 'very_long', 'load'];

/** 0–1: long days want the carbs of the plate high; the rest of the days any balanced plate does. */
export function levelScore(recipe: Recipe<FoodId>, level: FuelLevel): number {
  const { kcal, carbsG } = recipeMacros(recipe);
  const share = kcal > 0 ? (carbsG * 4) / kcal : 0;
  const wanted = CARBY_LEVELS.includes(level) ? 0.6 : level === 'moderate' ? 0.5 : 0.42;
  return Math.max(0, 1 - Math.abs(share - wanted) * 2.5);
}

export interface RankInput {
  recipes: readonly Recipe<FoodId>[];
  profile: Restrictions;
  slot?: MenuSlot | null;
  affinity: Affinity;
  level: FuelLevel;
}

/** Recipes the athlete can eat, best first. Same input, same order. */
export function rankRecipes({ recipes, profile, slot, affinity, level }: RankInput): Recipe<FoodId>[] {
  return recipes
    .filter((r) => (!slot || r.slots.includes(slot)) && canEat(r, profile))
    .map((recipe) => ({ recipe, score: affinityScore(recipe, affinity) * 1.5 + levelScore(recipe, level) }))
    .sort((a, b) => b.score - a.score || a.recipe.id.localeCompare(b.recipe.id))
    .map((r) => r.recipe);
}
