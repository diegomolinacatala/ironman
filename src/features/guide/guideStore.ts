/** The guide's state on this device, one shared copy per account (Hoy, Guía and the screens that teach by being opened). */
import { useEffect, useSyncExternalStore } from 'react';

import { useAuth } from '@/data/context';
import type { ISODate } from '@/domain/types';
import { readUserJson, removeUserKey, writeUserJson } from '@/integrations/deviceState';

import { parseGuideState, startState, type GuideState } from './guideModel';

interface Snapshot {
  userId: string | null;
  /** Null: this account has no guide on this device. */
  state: GuideState | null;
}

const NOT_READ: Snapshot = { userId: null, state: null };
let snapshot: Snapshot = NOT_READ;
const listeners = new Set<() => void>();

function publish(next: Snapshot): void {
  snapshot = next;
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The guide of `userId` as it is stored (null = none). */
export async function readGuide(userId: string): Promise<GuideState | null> {
  return parseGuideState(await readUserJson<unknown>('guide', userId, null));
}

/** Signing up starts it. Whoever already had an account has none. */
export async function startGuide(userId: string, today: ISODate): Promise<void> {
  const state = startState(today);
  publish({ userId, state });
  await writeUserJson('guide', userId, state);
}

/** The account was deleted: nothing of it stays on the device. */
export async function forgetGuide(userId: string): Promise<void> {
  await removeUserKey('guide', userId);
}

export function updateGuide(change: (state: GuideState) => GuideState): void {
  const { userId, state } = snapshot;
  if (!userId || !state) return;
  const next = change(state);
  if (next === state) return;
  publish({ userId, state: next });
  void writeUserJson('guide', userId, next);
}

/** Undefined until it is read from the device. */
export function useGuideState(): GuideState | null | undefined {
  const userId = useAuth().session?.userId ?? null;
  useEffect(() => {
    if (!userId || snapshot.userId === userId) return;
    void readGuide(userId).then((state) => {
      // Signing up may have started it meanwhile.
      if (snapshot.userId !== userId) publish({ userId, state });
    });
  }, [userId]);
  const shared = useSyncExternalStore(subscribe, () => snapshot, () => snapshot);
  return userId && shared.userId === userId ? shared.state : undefined;
}

/** Tests only. */
export function resetGuide(state: GuideState | null = null, userId: string | null = null): void {
  publish({ userId, state });
}
