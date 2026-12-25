/** Shapes of the recipe catalogue (domain/foods.ts, domain/recipes.ts). */
import type { Allergen, MenuSlot } from './types';

export const SHOP_SECTIONS = ['produce', 'meat', 'fish', 'dairy', 'bakery', 'pantry', 'frozen', 'drinks'] as const;
export type ShopSection = (typeof SHOP_SECTIONS)[number];

/** What decides whether a diet may eat it. 'animal' = other animal origin a vegan avoids (honey). */
export type FoodOrigin = 'plant' | 'egg' | 'dairy' | 'animal' | 'fish' | 'meat';

export interface Food {
  /** Name on the shopping list, singular or mass («Arroz», «Huevos»). */
  name: string;
  section: ShopSection;
  origin: FoodOrigin;
  /** Every EU allergen it contains (gluten cereals, oats included). */
  allergens: readonly Allergen[];
  /** Per 100 g of the food AS WEIGHED IN THE RECIPES (raw/dry unless the name says cooked): kcal, carbs, protein, fat. */
  per100: readonly [kcal: number, carbsG: number, proteinG: number, fatG: number];
  /** Sold and cooked by units («2 huevos»): grams of one. */
  unit?: { one: string; many: string; grams: number };
  /** Counted in ml instead of g on screen. */
  liquid?: boolean;
  /** Salt, spices, oil, vinegar: at home already; listed apart as «Básicos». */
  staple?: boolean;
  /** Other words the athlete may use for it, lower case («champis»). */
  aliases?: readonly string[];
}

export interface RecipeIngredient<Id extends string = string> {
  food: Id;
  grams: number;
}

export interface Recipe<Id extends string = string> {
  /** Stable kebab-case id: saved in menus and logs, never renamed. */
  id: string;
  title: string;
  slots: readonly MenuSlot[];
  /** Total minutes until it is on the table. */
  minutes: number;
  /** For ONE serving. */
  ingredients: readonly RecipeIngredient<Id>[];
  steps: readonly string[];
}
