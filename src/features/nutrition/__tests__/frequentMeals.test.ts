import { describe, expect, it } from '@jest/globals';

import { dayTarget } from '@/domain/nutritionTargets';
import type { NutritionLog } from '@/domain/types';

import { frequentMeals, repeatDraft } from '../frequentMeals';
import { scaleForm } from '../MealEditSheet';
import { carbsLeft, dayLine } from '../targetCopy';

const TODAY = '2026-12-23';
const log = (id: string, description: string, patch: Partial<NutritionLog> = {}): NutritionLog => ({
  id, userId: 'me', date: '2026-12-20', meal: 'breakfast', description, kcal: 500, carbsG: 60, proteinG: 20, fatG: 15, createdAt: `2026-12-20T08:00:0${id}.000Z`, ...patch,
});

describe('usual meals', () => {
  it('groups the same words, keeps the latest numbers and needs at least two', () => {
    const list = frequentMeals([log('1', 'Avena con plátano'), log('2', ' avena con platano ', { kcal: 550 }), log('3', 'Tostadas')], 'breakfast', TODAY);
    expect(list.map((f) => [f.log.kcal, f.times])).toEqual([[550, 2]]);
  });

  it('the AI words the same plate in different ways', () => {
    expect(frequentMeals([log('1', 'Tostada de tomate'), log('2', 'Tostadas con tomate')], 'breakfast', TODAY)).toHaveLength(1);
  });

  it('leaves out other slots, doubtful photos and what is already logged today', () => {
    const twice = [log('1', 'Avena'), log('2', 'Avena')];
    expect(frequentMeals(twice, 'dinner', TODAY)).toEqual([]);
    expect(frequentMeals(twice.map((l) => ({ ...l, needsReview: true })), 'breakfast', TODAY)).toEqual([]);
    expect(frequentMeals([...twice, log('3', 'Avena', { date: TODAY })], 'breakfast', TODAY)).toEqual([]);
  });

  it('repeats the meal as a new one', () => {
    expect(repeatDraft(log('1', 'Avena'), TODAY)).toEqual({ date: TODAY, meal: 'breakfast', description: 'Avena', kcal: 500, carbsG: 60, proteinG: 20, fatG: 15 });
  });
});

describe('portion and day words', () => {
  const totals = { kcal: 1240, carbsG: 100, proteinG: 60, fatG: 40, hasMacros: true };

  it('half a plate halves the numbers and leaves the unknown ones empty', () => {
    expect(scaleForm({ meal: 'lunch', description: 'x', kcal: '641', carbsG: '95', proteinG: '', fatG: '14' }, 0.5)).toEqual({ kcal: '321', carbsG: '48', proteinG: '', fatG: '7' });
  });

  it('shows a range and what is left, and says nothing once the minimum is reached', () => {
    const target = dayTarget(70, 'moderate');
    expect(dayLine(totals, target)).toMatch(/^1\.?240 de .+-.+ kcal$/);
    expect(dayLine({ ...totals, hasMacros: false, kcal: 0 }, null)).toBeNull();
    expect(carbsLeft(totals, target)).toBe('Quedan unos 250 g de hidratos');
    expect(carbsLeft({ ...totals, carbsG: 900 }, target)).toBeNull();
  });
});
