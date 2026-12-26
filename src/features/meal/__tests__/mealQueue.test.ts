/** «Foto y ya»: no photo is lost, no meal is saved twice, nothing is written for an account that left. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';

import { RepositoryError } from '@/data/repository';
import type { MealAnalysis, NutritionDraft, NutritionLog } from '@/domain/types';

import { MEAL_QUEUE_KEY, clearMealQueues, enqueueMeal, getQueuedMeals, loadMealQueue, patchQueuedMeal, removeQueuedMeal } from '../mealQueue';
import { GIVE_UP_AFTER_MS, RETRY_WAITS_MS, processMealQueue } from '../mealQueueSync';

const mockBase64 = jest.fn(async (_id: string): Promise<string | null> => 'QUJD');
jest.mock('@/integrations/camera/mealPhoto', () => ({ mealPhotoBase64: (id: string) => mockBase64(id), forgetMealPhoto: jest.fn() }));

const ANALYSIS: MealAnalysis = {
  meal: 'lunch', description: 'Pasta con atún', items: [], kcal: 640, carbsG: 95, proteinG: 38, fatG: 14, confidence: 'high', tip: null, engine: 'ai',
};
const NOW = 1_000_000;
const analyzeMeal = jest.fn(async (_input: unknown): Promise<MealAnalysis> => ANALYSIS);
const createNutrition = jest.fn(async (draft: NutritionDraft): Promise<NutritionLog> => ({ ...draft, id: draft.id ?? 'x' }) as unknown as NutritionLog);
const onSaved = jest.fn();
let stopped = false;
const run = (now = NOW) => processMealQueue({ repo: { analyzeMeal, createNutrition } as never, userId: 'me', stopped: () => stopped, onSaved, now: () => now });
const add = (id = 'm1') => enqueueMeal('me', { id, date: '2026-12-23', time: '14:10' }, NOW);

beforeEach(async () => {
  jest.clearAllMocks();
  analyzeMeal.mockImplementation(async () => ANALYSIS);
  mockBase64.mockImplementation(async () => 'QUJD');
  stopped = false;
  await clearMealQueues();
  await AsyncStorage.clear();
});

describe('meal photo queue', () => {
  it('reads the photo and saves the meal with the date, time and id of the photo', async () => {
    await add();
    await run();
    expect(analyzeMeal).toHaveBeenCalledWith({ date: '2026-12-23', time: '14:10', imageBase64: 'QUJD' });
    expect(createNutrition).toHaveBeenCalledWith(expect.objectContaining({ id: 'm1', date: '2026-12-23', meal: 'lunch', kcal: 640, needsReview: false }));
    expect(getQueuedMeals('me')).toEqual([]);
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  it('a doubtful photo is saved too, marked to review', async () => {
    analyzeMeal.mockResolvedValueOnce({ ...ANALYSIS, confidence: 'low' });
    await add();
    await run();
    expect(createNutrition).toHaveBeenCalledWith(expect.objectContaining({ needsReview: true }));
  });

  it('is on disk before the screen closes and survives a restart', async () => {
    await add();
    const raw = await AsyncStorage.getItem(`${MEAL_QUEUE_KEY}.user.me`);
    await clearMealQueues();
    await AsyncStorage.setItem(`${MEAL_QUEUE_KEY}.user.me`, raw ?? '');
    await loadMealQueue('me');
    expect(getQueuedMeals('me').map((m) => m.id)).toEqual(['m1']);
  });

  it('without connection it waits and counts nothing against the photo', async () => {
    analyzeMeal.mockRejectedValueOnce(new RepositoryError('network', 'Sin conexión'));
    await add();
    await add('m2');
    await run();
    expect(analyzeMeal).toHaveBeenCalledTimes(1);
    expect(getQueuedMeals('me').map((m) => m.failures)).toEqual([0, 0]);
    await run();
    expect(getQueuedMeals('me')).toEqual([]);
  });

  it('without AI quota it does not save a made-up estimate and tries later', async () => {
    analyzeMeal.mockResolvedValueOnce({ ...ANALYSIS, engine: 'rules', fallbackReason: 'rate_limited' });
    await add();
    await run();
    expect(createNutrition).not.toHaveBeenCalled();
    expect(getQueuedMeals('me')[0]).toMatchObject({ failures: 1, nextTryAt: NOW + RETRY_WAITS_MS[0]! });
    await run(NOW + 1);
    expect(analyzeMeal).toHaveBeenCalledTimes(1);
    await run(NOW + RETRY_WAITS_MS[0]!);
    expect(getQueuedMeals('me')).toEqual([]);
  });

  it('after days without an answer it asks the athlete', async () => {
    analyzeMeal.mockResolvedValue({ ...ANALYSIS, fallbackReason: 'ai_unavailable' });
    await add();
    await run(NOW + GIVE_UP_AFTER_MS);
    expect(getQueuedMeals('me')[0]?.blocked).toBe('failed');
  });

  it.each([
    [{ ...ANALYSIS, fallbackReason: 'consent_required' }, 'consent'],
    [{ ...ANALYSIS, kcal: null }, 'no_food'],
  ])('what only the athlete can solve stops retrying (%#)', async (analysis, blocked) => {
    analyzeMeal.mockResolvedValueOnce(analysis as MealAnalysis);
    await add();
    await run();
    await run(NOW + GIVE_UP_AFTER_MS * 2);
    expect(getQueuedMeals('me')[0]?.blocked).toBe(blocked);
    expect(analyzeMeal).toHaveBeenCalledTimes(1);
  });

  it('a photo that is gone does not block the others', async () => {
    mockBase64.mockResolvedValueOnce(null);
    await add();
    await add('m2');
    await run();
    expect(getQueuedMeals('me').map((m) => [m.id, m.blocked])).toEqual([['m1', 'failed']]);
  });

  it('a failed save keeps the analysis: the AI is not asked twice', async () => {
    createNutrition.mockRejectedValueOnce(new RepositoryError('network', 'Sin conexión'));
    await add();
    await run();
    await run();
    expect(analyzeMeal).toHaveBeenCalledTimes(1);
    expect(createNutrition).toHaveBeenCalledTimes(2);
    expect(getQueuedMeals('me')).toEqual([]);
  });

  it('a photo deleted, or an account that left, while the AI was reading is not saved', async () => {
    await add();
    analyzeMeal.mockImplementationOnce(async () => {
      removeQueuedMeal('me', 'm1');
      return ANALYSIS;
    });
    await run();
    await add('m2');
    analyzeMeal.mockImplementationOnce(async () => {
      stopped = true;
      return ANALYSIS;
    });
    await run();
    expect(createNutrition).not.toHaveBeenCalled();
  });

  it('accounts do not see each other and sign-out empties the phone', async () => {
    await add();
    await loadMealQueue('other');
    expect(getQueuedMeals('other')).toEqual([]);
    await loadMealQueue('me');
    expect(getQueuedMeals('me')).toHaveLength(1);
    patchQueuedMeal('me', 'm1', { failures: 2 });
    await clearMealQueues();
    expect((await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(MEAL_QUEUE_KEY))).toEqual([]);
  });
});
