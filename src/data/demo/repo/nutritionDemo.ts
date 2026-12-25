/** Demo «Tu alimentación» and weekly menus, with the same validation as Supabase. */
import type { ISODate, MealPlan, NutritionProfile } from '@/domain/types';

import type { Repository } from '../../repository';
import { cleanMealPlan, cleanNutritionProfile } from '../../nutritionInput';
import { requireMe, type DemoDeps } from './common';

export type NutritionMethods = Pick<
  Repository,
  'getNutritionProfile' | 'saveNutritionProfile' | 'getMealPlan' | 'saveMealPlan'
>;

const stripOwner = <T extends { userId: string }>({ userId: _userId, ...rest }: T): Omit<T, 'userId'> => rest;

export function nutritionDemo({ store }: DemoDeps): NutritionMethods {
  return {
    async getNutritionProfile(): Promise<NutritionProfile | null> {
      const me = await requireMe(store);
      const found = (await store.read()).nutritionProfiles?.find((p) => p.userId === me);
      return found ? stripOwner(found) : null;
    },
    async saveNutritionProfile(profile: NutritionProfile): Promise<NutritionProfile> {
      const clean = cleanNutritionProfile(profile);
      const me = await requireMe(store);
      return store.update((db) => ({
        db: { ...db, nutritionProfiles: [...(db.nutritionProfiles ?? []).filter((p) => p.userId !== me), { ...clean, userId: me }] },
        result: clean,
      }));
    },
    async getMealPlan(weekStart: ISODate): Promise<MealPlan | null> {
      const me = await requireMe(store);
      const found = (await store.read()).mealPlans?.find((p) => p.userId === me && p.weekStart === weekStart);
      return found ? stripOwner(found) : null;
    },
    async saveMealPlan(plan: MealPlan): Promise<MealPlan> {
      const clean = cleanMealPlan(plan);
      const me = await requireMe(store);
      return store.update((db) => {
        const others = (db.mealPlans ?? []).filter((p) => !(p.userId === me && p.weekStart === clean.weekStart));
        return { db: { ...db, mealPlans: [...others, { ...clean, userId: me }] }, result: clean };
      });
    },
  };
}
