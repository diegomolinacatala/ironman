/**
 * «Foto y ya»: a meal photo waits here, on the phone, until the AI has read it
 * and the meal is saved. The athlete never waits for it.
 *
 * Persisted in AsyncStorage per account; the photo itself is already where it
 * will stay (`meals/<id>.jpg`), because the meal is saved with this same id. A
 * retry after a lost answer therefore cannot write the meal twice.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

import type { ISODate, ISOTime, MealAnalysis, UUID } from '@/domain/types';
import { logger } from '@/lib/logger';

export const MEAL_QUEUE_KEY = 'rti.meal.queue.v1';

/** Why a photo needs the athlete: nothing will happen to it by itself any more. */
export type MealBlock = 'consent' | 'no_food' | 'failed';

export interface QueuedMeal {
  id: UUID;
  date: ISODate;
  time: ISOTime;
  queuedAt: number;
  /** Set once the AI has answered: saving it again never spends quota twice. */
  analysis?: MealAnalysis;
  blocked?: MealBlock;
  failures: number;
  /** The last try found no connection. */
  offline?: boolean;
  /** Not before this moment (epoch ms). */
  nextTryAt: number;
}

export const isWaiting = (meal: QueuedMeal): boolean => Boolean(meal.offline) || meal.failures > 0;

const EMPTY: readonly QueuedMeal[] = [];
let state: { userId: UUID | null; items: readonly QueuedMeal[] } = { userId: null, items: EMPTY };
let loading: { userId: UUID; promise: Promise<void> } | null = null;
let writes: Promise<void> = Promise.resolve();
const listeners = new Set<() => void>();

const keyFor = (userId: UUID): string => `${MEAL_QUEUE_KEY}.user.${userId}`;

export function subscribeMealQueue(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function set(userId: UUID, items: readonly QueuedMeal[]): void {
  state = { userId, items: items.length > 0 ? items : EMPTY };
  listeners.forEach((l) => l());
  const snapshot = JSON.stringify(items);
  writes = writes
    .then(() => (items.length > 0 ? AsyncStorage.setItem(keyFor(userId), snapshot) : AsyncStorage.removeItem(keyFor(userId))))
    .catch((error: unknown) => logger.warn('meal queue: could not save', error));
}

function isQueued(value: unknown): value is QueuedMeal {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  return typeof v.id === 'string' && typeof v.date === 'string' && typeof v.time === 'string' && typeof v.failures === 'number' && typeof v.nextTryAt === 'number' && typeof v.queuedAt === 'number';
}

function parse(raw: string | null): QueuedMeal[] {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value) ? value.filter(isQueued) : [];
  } catch {
    return [];
  }
}

export function loadMealQueue(userId: UUID): Promise<void> {
  if (loading?.userId === userId) return loading.promise;
  state = { userId, items: EMPTY };
  listeners.forEach((l) => l());
  const promise = writes
    .then(() => AsyncStorage.getItem(keyFor(userId)))
    .then((raw) => {
      if (state.userId !== userId) return;
      const here = new Set(state.items.map((i) => i.id));
      const stored = parse(raw).filter((i) => !here.has(i.id));
      if (stored.length > 0) set(userId, [...stored, ...state.items]);
    })
    .catch((error: unknown) => logger.warn('meal queue: could not read', error));
  loading = { userId, promise };
  return promise;
}

export function getQueuedMeals(userId: UUID | null | undefined): readonly QueuedMeal[] {
  return userId && state.userId === userId ? state.items : EMPTY;
}

export async function enqueueMeal(userId: UUID, meal: Pick<QueuedMeal, 'id' | 'date' | 'time'>, now: number = Date.now()): Promise<void> {
  await loadMealQueue(userId);
  set(userId, [...getQueuedMeals(userId), { ...meal, queuedAt: now, failures: 0, nextTryAt: 0 }]);
  // The app may be closed right after the photo: what waits must already be on disk.
  await writes;
}

export function patchQueuedMeal(userId: UUID, id: UUID, patch: Partial<QueuedMeal>): void {
  const items = getQueuedMeals(userId);
  if (items.some((i) => i.id === id)) set(userId, items.map((i) => (i.id === id ? { ...i, ...patch } : i)));
}

export function removeQueuedMeal(userId: UUID, id: UUID): void {
  const items = getQueuedMeals(userId);
  if (items.some((i) => i.id === id)) set(userId, items.filter((i) => i.id !== id));
}

/** Sign-out deletes the photos of this phone, so what waited for them goes too. */
export async function clearMealQueues(): Promise<void> {
  state = { userId: null, items: EMPTY };
  loading = null;
  listeners.forEach((l) => l());
  await writes;
  const keys = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(`${MEAL_QUEUE_KEY}.user.`));
  if (keys.length > 0) await AsyncStorage.multiRemove(keys);
}

export function useQueuedMeals(userId: UUID | null | undefined): readonly QueuedMeal[] {
  return useSyncExternalStore(
    subscribeMealQueue,
    () => getQueuedMeals(userId),
    () => EMPTY,
  );
}
