/**
 * The guided session of this phone (docs/GYM.md §4): what `/gym/session` runs, kept on the device until its results
 * are saved, so that it survives closing the app and works without coverage. One at a time and per athlete.
 */
import { randomUUID } from 'expo-crypto';
import { useEffect, useState } from 'react';

import { useRepository } from '@/data/context';
import { useDeleteWorkout } from '@/data/queries';
import type { JointPlan } from '@/domain/gym/pair';
import type { LiveState } from '@/domain/gym/session';
import type { Figure, GymTable } from '@/domain/gym/types';
import { logger } from '@/lib/logger';
import { readJson, removeKey, writeJson } from '@/lib/storage';

import type { Felt } from './session/driver';

/** List, the coach on screen, or only their voice. */
export type SessionMode = 'list' | 'coach' | 'listen';

/** Somebody training next to the athlete without the app: nothing of theirs is stored. */
export interface SessionGuest {
  /** `guest:<n>`, as in the plan. */
  id: string;
  name: string;
  figure: Figure;
}

export interface CurrentSession {
  /** `exercise_logs.sessionId`. */
  id: string;
  userId: string;
  /** null = made without coverage: the workout is created when it ends. */
  workoutId: string | null;
  /** Nobody planned that workout: starting the table made it. */
  made?: boolean;
  table: GymTable;
  /** With guests on this same phone; null = the table, alone. The athlete is `userId` in it. */
  plan: JointPlan | null;
  guests: SessionGuest[];
  mode: SessionMode;
  /** Relaxing mode (mobility). */
  relax: boolean;
  /** `LiveState` of the engine, read with `parseState`; null = not started. */
  state: unknown;
  /** Finished and asked to save, but its workout could not be made without coverage. */
  pending?: Felt;
}

/** Its end is still to save. */
export const isFinished = ({ state }: Pick<CurrentSession, 'state'>): boolean => typeof (state as Partial<LiveState> | null)?.endedAt === 'number';

const KEY = 'rti.gym.current.v1';

export async function readCurrentSession(userId: string): Promise<CurrentSession | null> {
  const saved = await readJson<CurrentSession | null>(KEY, null);
  return saved?.userId === userId ? saved : null;
}

export const saveCurrentSession = (session: CurrentSession): Promise<void> => writeJson(KEY, session);
export const clearCurrentSession = (): Promise<void> => removeKey(KEY);

/** Leaves the table ready for `/gym/session`; navigate there afterwards. */
export async function prepareSession(session: Omit<CurrentSession, 'id' | 'state' | 'plan' | 'guests'> & Partial<Pick<CurrentSession, 'plan' | 'guests'>>): Promise<void> {
  await saveCurrentSession({ plan: null, guests: [], ...session, id: randomUUID(), state: null });
}

/** Throws away the workout that starting a table made, unless it has been done meanwhile. */
export function useDropMade(): (session: Pick<CurrentSession, 'made' | 'workoutId'>) => Promise<void> {
  const repo = useRepository();
  const remove = useDeleteWorkout();
  return async ({ made, workoutId }) => {
    if (!made || !workoutId) return;
    try {
      // shortcut: without coverage it stays planned, queue it when somebody misses it.
      if ((await repo.getWorkout(workoutId))?.status === 'planned') await remove.mutateAsync(workoutId);
    } catch (error) {
      logger.warn('gym: the workout of a discarded session is still there', error);
    }
  };
}

/** The session left halfway, to offer «Seguir». `undefined` while it is being read. */
export function useCurrentSession(userId: string | undefined, refresh: unknown = null): CurrentSession | null | undefined {
  const [session, setSession] = useState<CurrentSession | null | undefined>(undefined);
  useEffect(() => {
    if (!userId) return;
    let alive = true;
    void readCurrentSession(userId).then((read) => alive && setSession(read));
    return () => {
      alive = false;
    };
  }, [userId, refresh]);
  return session;
}
