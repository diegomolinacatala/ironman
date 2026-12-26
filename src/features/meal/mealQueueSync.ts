/**
 * Reads the waiting photos with the AI and saves each meal, one at a time.
 * What can pass (no connection, the day's AI quota) is tried again later; what
 * cannot (no permission, no food in the photo) waits for the athlete.
 */
import type { MealAnalysis, UUID } from '@/domain/types';
import { RepositoryError, type Repository } from '@/data/repository';
import { forgetMealPhoto, mealPhotoBase64 } from '@/integrations/camera/mealPhoto';
import { logger } from '@/lib/logger';

import { getQueuedMeals, patchQueuedMeal, removeQueuedMeal, type MealBlock, type QueuedMeal } from './mealQueue';

const MINUTE = 60_000;
/** Waits between tries when the AI does not answer; the last one repeats (the quota comes back the next day). */
export const RETRY_WAITS_MS: readonly number[] = [MINUTE, 5 * MINUTE, 15 * MINUTE, 60 * MINUTE, 180 * MINUTE];
/** After this long it is the athlete's turn to write it down. */
export const GIVE_UP_AFTER_MS = 3 * 24 * 60 * MINUTE;

export interface MealQueueDeps {
  repo: Pick<Repository, 'analyzeMeal' | 'createNutrition'>;
  userId: UUID;
  /** True once the account signed out or changed: nothing may be written any more. */
  stopped: () => boolean;
  onSaved: () => void;
  now?: () => number;
}

type Outcome = { kind: 'ok'; analysis: MealAnalysis } | { kind: 'blocked'; block: MealBlock } | { kind: 'later' } | { kind: 'offline' };

const NO_PERMISSION: readonly string[] = ['consent_required', 'disabled'];
/** Not the photo's fault and nothing was tried: do not count it. */
const isOffline = (error: unknown): boolean => error instanceof RepositoryError && (error.code === 'network' || error.code === 'not_authenticated');
const isRefused = (error: unknown): boolean => error instanceof RepositoryError && error.code === 'validation';

function outcomeOf(analysis: MealAnalysis): Outcome {
  if (analysis.fallbackReason) return NO_PERMISSION.includes(analysis.fallbackReason) ? { kind: 'blocked', block: 'consent' } : { kind: 'later' };
  return analysis.kcal === null ? { kind: 'blocked', block: 'no_food' } : { kind: 'ok', analysis };
}

async function analyze({ repo }: MealQueueDeps, meal: QueuedMeal): Promise<Outcome> {
  if (meal.analysis) return { kind: 'ok', analysis: meal.analysis };
  const imageBase64 = await mealPhotoBase64(meal.id);
  if (!imageBase64) return { kind: 'blocked', block: 'failed' };
  return outcomeOf(await repo.analyzeMeal({ date: meal.date, time: meal.time, imageBase64 }));
}

function fromError(error: unknown): Outcome {
  if (isOffline(error)) return { kind: 'offline' };
  logger.warn('meal queue: try failed', error);
  return isRefused(error) ? { kind: 'blocked', block: 'failed' } : { kind: 'later' };
}

function retryLater(userId: UUID, meal: QueuedMeal, now: number): void {
  if (now - meal.queuedAt >= GIVE_UP_AFTER_MS) {
    patchQueuedMeal(userId, meal.id, { blocked: 'failed' });
    return;
  }
  const wait = RETRY_WAITS_MS[Math.min(meal.failures, RETRY_WAITS_MS.length - 1)] ?? MINUTE;
  patchQueuedMeal(userId, meal.id, { failures: meal.failures + 1, nextTryAt: now + wait });
}

/** The photo is still waiting: not deleted by the athlete and not from an account that left. */
const isCurrent = ({ stopped, userId }: MealQueueDeps, id: UUID): boolean => !stopped() && getQueuedMeals(userId).some((m) => m.id === id);

/** One pass over what is due. Stops at the first sign of no connection. */
export async function processMealQueue(deps: MealQueueDeps): Promise<void> {
  const { repo, userId, onSaved, now = Date.now } = deps;
  const due = getQueuedMeals(userId).filter((m) => !m.blocked && m.nextTryAt <= now());
  for (const meal of due) {
    if (!isCurrent(deps, meal.id)) continue;
    if (meal.offline) patchQueuedMeal(userId, meal.id, { offline: false });
    let outcome = await analyze(deps, meal).catch(fromError);
    if (!isCurrent(deps, meal.id)) continue;
    if (outcome.kind === 'ok') {
      const { analysis } = outcome;
      patchQueuedMeal(userId, meal.id, { analysis });
      const { description, kcal, carbsG, proteinG, fatG } = analysis;
      try {
        await repo.createNutrition({
          id: meal.id,
          date: meal.date,
          meal: analysis.meal,
          description,
          kcal,
          carbsG,
          proteinG,
          fatG,
          needsReview: analysis.confidence === 'low',
        });
        removeQueuedMeal(userId, meal.id);
        forgetMealPhoto(meal.id);
        onSaved();
        continue;
      } catch (error) {
        outcome = fromError(error);
      }
    }
    if (outcome.kind === 'offline') {
      due.forEach((m) => patchQueuedMeal(userId, m.id, { offline: true }));
      return;
    }
    if (outcome.kind === 'blocked') patchQueuedMeal(userId, meal.id, { blocked: outcome.block });
    if (outcome.kind === 'later') retryLater(userId, meal, now());
  }
}
