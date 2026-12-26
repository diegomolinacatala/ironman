/** What the coach and Claude know about how the athlete eats: diet, allergies and each day's target. */
import { addDays } from '../dates.ts';
import type { ISODate, NutritionProfile, Race, Workout } from '../types.ts';
import { ALLERGEN_LABEL, DIET_LABEL, dayTarget, FUEL_LEVEL_LABEL, fuelLevel } from './domain/nutritionTargets.ts';
import type { Range } from './domain/nutritionTargets.ts';

const TARGET_DAYS = 7;

export interface FoodView {
  weightKg: number | null;
  diet: string;
  allergies: string[];
  dislikes: string[];
  /** From today on, only for days whose sessions were read; empty without a weight. */
  targets: { date: ISODate; level: string; carbsG: Range; proteinG: Range; kcal: Range }[];
}

export function foodView(profile: NutritionProfile, today: ISODate, until: ISODate, workouts: readonly Workout[], races: readonly Race[]): FoodView {
  return {
    weightKg: profile.weightKg,
    diet: DIET_LABEL[profile.diet],
    allergies: profile.allergens.map((a) => ALLERGEN_LABEL[a]),
    dislikes: profile.dislikes,
    targets: Array.from({ length: TARGET_DAYS }, (_, i) => addDays(today, i)).filter((date) => date <= until).flatMap((date) => {
      const level = fuelLevel(date, workouts, races);
      const target = dayTarget(profile.weightKg, level);
      return target ? [{ date, level: FUEL_LEVEL_LABEL[level], carbsG: target.carbsG, proteinG: target.proteinG, kcal: target.kcal }] : [];
    }),
  };
}
