/** «He comido»: a dish of the catalogue goes to the log as it is, with no AI. */
import { useState } from 'react';

import { useCreateNutrition } from '@/data/queries';
import type { FoodId } from '@/domain/foods';
import type { Recipe } from '@/domain/recipeTypes';
import type { ISODate, MenuSlot } from '@/domain/types';
import { errorMessage, logger } from '@/lib/logger';
import { haptics } from '@/ui';

import { recipeDraft } from './foodModel';

export function useEatRecipe() {
  const create = useCreateNutrition();
  const [error, setError] = useState<string | null>(null);
  const eat = async (recipe: Recipe<FoodId>, portion: number, date: ISODate, slot: MenuSlot): Promise<boolean> => {
    if (create.isPending) return false;
    setError(null);
    try {
      await create.mutateAsync(recipeDraft(recipe, portion, date, slot));
      haptics.success();
      return true;
    } catch (err) {
      logger.warn('log recipe failed', err);
      setError(errorMessage(err, 'No se ha podido guardar la comida.'));
      return false;
    }
  };
  return { eat, saving: create.isPending, error };
}
