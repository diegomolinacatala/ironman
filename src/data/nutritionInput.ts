/** Checks «Tu alimentación» and menus before saving them (Supabase and demo alike). */
import type { MealPlan, NutritionProfile } from '@/domain/types';
import { firstError, mealPlanSchema, nutritionProfileSchema } from '@/domain/validation';

import { RepositoryError } from './repository';

export function cleanNutritionProfile(profile: NutritionProfile): NutritionProfile {
  const result = nutritionProfileSchema.safeParse(profile);
  if (!result.success) throw new RepositoryError('validation', firstError(result) ?? 'Revisa los datos.');
  const { weightKg } = result.data;
  return { ...result.data, weightKg: weightKg === null ? null : Math.round(weightKg * 10) / 10 };
}

export function cleanMealPlan(plan: MealPlan): MealPlan {
  const result = mealPlanSchema.safeParse(plan);
  if (!result.success) throw new RepositoryError('validation', firstError(result) ?? 'El menú no es válido.');
  return result.data;
}
