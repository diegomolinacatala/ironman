/**
 * «Tu alimentación» (`nutrition_profiles`) and the weekly menus (`meal_plans`):
 * own rows, RLS. A server without the nutrition migration reads as «nothing
 * told yet» and answers a clear message when saving.
 */
import { ALLERGENS, DIETS, FUEL_LEVELS, MENU_SLOTS, type FuelLevel, type ISODate, type MealPlan, type MenuMeal, type NutritionProfile } from '@/domain/types';
import { logger } from '@/lib/logger';

import { RepositoryError, type Repository } from '../repository';
import { cleanMealPlan, cleanNutritionProfile } from '../nutritionInput';
import { run, runVoid, type SupabaseCtx } from './base';
import { asNumber, asString, isRecord, oneOf, oneOfOr } from './narrow';

type NutritionMethods = Pick<Repository, 'getNutritionProfile' | 'saveNutritionProfile' | 'getMealPlan' | 'saveMealPlan'>;

export const NUTRITION_UNAVAILABLE = 'El servidor aún no tiene la parte de alimentación: hay que actualizarlo.';
/** Missing table: Postgres / PostgREST schema cache. */
const MISSING_TABLE: readonly unknown[] = ['42P01', 'PGRST205'];

function isMissingTable(error: unknown): boolean {
  return error instanceof RepositoryError && isRecord(error.cause) && MISSING_TABLE.includes(error.cause.code);
}

const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

export function rowToNutritionProfile(row: Record<string, unknown>): NutritionProfile {
  return {
    weightKg: asNumber(row.weight_kg),
    diet: oneOfOr(row.diet, DIETS, 'omnivore'),
    allergens: list(row.allergens).flatMap((a) => oneOf(a, ALLERGENS) ?? []),
    dislikes: list(row.dislikes).flatMap((d) => asString(d) ?? []),
    servings: asNumber(row.servings) ?? 1,
  };
}

function toMeal(value: unknown): MenuMeal | null {
  if (!isRecord(value)) return null;
  const date = asString(value.date);
  const recipeId = asString(value.recipeId);
  const slot = oneOf(value.slot, MENU_SLOTS);
  return date && recipeId && slot ? { date, slot, recipeId, portion: asNumber(value.portion) ?? 1 } : null;
}

export function rowToMealPlan(row: Record<string, unknown>): MealPlan {
  const levels: Record<ISODate, FuelLevel> = {};
  Object.entries(isRecord(row.levels) ? row.levels : {}).forEach(([date, value]) => {
    const level = oneOf(value, FUEL_LEVELS);
    if (level) levels[date] = level;
  });
  const bought: Record<string, number> = {};
  Object.entries(isRecord(row.bought) ? row.bought : {}).forEach(([food, value]) => {
    const grams = asNumber(value);
    if (grams !== null) bought[food] = grams;
  });
  return { weekStart: asString(row.week_start) ?? '', meals: list(row.meals).flatMap((m) => toMeal(m) ?? []), levels, bought };
}

export function nutritionApi(ctx: SupabaseCtx): NutritionMethods {
  const { client } = ctx;

  async function readOrNull<T>(what: string, read: () => Promise<T | null>): Promise<T | null> {
    try {
      return await read();
    } catch (error) {
      if (!isMissingTable(error)) throw error;
      logger.warn(`${what}: nutrition migration not applied`);
      return null;
    }
  }

  async function write(op: () => Promise<void>): Promise<void> {
    try {
      await op();
    } catch (error) {
      if (isMissingTable(error)) throw new RepositoryError('unavailable', NUTRITION_UNAVAILABLE, error);
      throw error;
    }
  }

  return {
    async getNutritionProfile() {
      const me = await ctx.userId();
      const row = await readOrNull('getNutritionProfile', () =>
        run<Record<string, unknown> | null>('getNutritionProfile', client.from('nutrition_profiles').select('*').eq('user_id', me).maybeSingle()),
      );
      return row ? rowToNutritionProfile(row) : null;
    },

    async saveNutritionProfile(profile) {
      const clean = cleanNutritionProfile(profile);
      const me = await ctx.userId();
      const row = {
        user_id: me,
        weight_kg: clean.weightKg,
        diet: clean.diet,
        allergens: clean.allergens,
        dislikes: clean.dislikes,
        servings: clean.servings,
      };
      await write(() => runVoid('saveNutritionProfile', client.from('nutrition_profiles').upsert(row, { onConflict: 'user_id' })));
      return clean;
    },

    async getMealPlan(weekStart) {
      const me = await ctx.userId();
      const row = await readOrNull('getMealPlan', () =>
        run<Record<string, unknown> | null>(
          'getMealPlan',
          client.from('meal_plans').select('*').eq('user_id', me).eq('week_start', weekStart).maybeSingle(),
        ),
      );
      return row ? rowToMealPlan(row) : null;
    },

    async saveMealPlan(plan) {
      const clean = cleanMealPlan(plan);
      const me = await ctx.userId();
      const row = { user_id: me, week_start: clean.weekStart, meals: clean.meals, levels: clean.levels, bought: clean.bought };
      await write(() => runVoid('saveMealPlan', client.from('meal_plans').upsert(row, { onConflict: 'user_id,week_start' })));
      return clean;
    },
  };
}
