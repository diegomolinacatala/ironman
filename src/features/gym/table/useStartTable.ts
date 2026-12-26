import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';

import { useAuth } from '@/data/context';
import { SaveTimeoutError, withTimeout } from '@/data/offline/offlineSync';
import { useCreateWorkout, useDeleteWorkout, useGymLive, useUpdateWorkout } from '@/data/queries';
import { tableDraft, tableSteps } from '@/domain/gym/steps';
import type { GymTable } from '@/domain/gym/types';
import type { ISODate, UUID } from '@/domain/types';
import { prepareSession, readCurrentSession, useCurrentSession, useDropMade, type CurrentSession, type SessionMode } from '@/features/gym/currentSession';
import { useUnfinishedLive } from '@/features/gym/live/rejoin';
import { confirmAsync } from '@/features/workouts/confirm';
import { logger } from '@/lib/logger';

/** A gym with bad coverage must not keep anybody waiting: past this the session starts and is saved at the end. */
const WAIT_MS = 4_000;

export interface StartInput {
  table: GymTable;
  /** The session it belongs to; null = it gets one of its own, today. */
  workoutId: UUID | null;
  today: ISODate;
  mode: SessionMode;
  relax: boolean;
  /** The session it has just been given. */
  onCreated: (id: UUID) => void;
}

export interface StartTable {
  /** Writes the table in its workout, leaves the session ready and opens it; one of this workout left halfway goes on. */
  start: (input: StartInput) => Promise<void>;
  starting: SessionMode | null;
  /** This workout has a session left halfway, which `start` opens: the button says «Seguir». */
  goesOn: (workoutId: UUID | null) => boolean;
}

/** Without coverage it starts all the same. */
export function useStartTable(): StartTable {
  const userId = useAuth().session?.userId;
  const create = useCreateWorkout();
  const update = useUpdateWorkout();
  const remove = useDeleteWorkout();
  const drop = useDropMade();
  /** The workout made from here: starting again is still not a session of the plan. */
  const madeId = useRef<UUID | null>(null);
  const busy = useRef(false);
  const [starting, setStarting] = useState<SessionMode | null>(null);
  const [visit, setVisit] = useState(0);
  const kept = useCurrentSession(userId, visit);
  const live = useGymLive(useUnfinishedLive()?.id).data;
  const free = useCallback(() => {
    busy.current = false;
    setStarting(null);
    setVisit((n) => n + 1);
  }, []);
  // Busy until the athlete is back here: a second tap while the session opens does nothing.
  useFocusEffect(free);

  const newWorkout = async (table: GymTable, today: ISODate): Promise<UUID | null> => {
    const making = create.mutateAsync(tableDraft(table, today));
    try {
      return (await withTimeout(making, WAIT_MS)).id;
    } catch (error) {
      logger.warn('gym: starting without a workout', error);
      // The end of the session creates one: this one, if it still arrives, would be a second.
      if (error instanceof SaveTimeoutError) making.then((late) => remove.mutateAsync(late.id)).catch(() => undefined);
      return null;
    }
  };

  const halfwayOf = (workoutId: UUID | null, session: CurrentSession | null | undefined) => {
    if (!workoutId) return null;
    if (session?.state && session.workoutId === workoutId) return '/gym/session' as const;
    return live?.myWorkoutId === workoutId ? (`/gym/session?live=${live.id}` as const) : null;
  };

  const start = async ({ table, workoutId, today, mode, relax, onCreated }: StartInput) => {
    if (busy.current || !userId) return;
    busy.current = true;
    setStarting(mode);
    const halfway = await readCurrentSession(userId);
    const open = halfwayOf(workoutId, halfway);
    if (open) return router.push(open);
    if (halfway?.state) {
      const other = await confirmAsync({
        title: 'Tienes una sesión a medias',
        message: 'Si empiezas otra, se pierde lo que hiciste en ella.',
        confirmLabel: 'Empezar otra',
        destructive: true,
      });
      if (!other) return free();
    }
    if (halfway && halfway.workoutId !== workoutId) void drop(halfway);
    let id = workoutId;
    if (id) {
      const patch = { steps: tableSteps(table), durationMin: table.minutes };
      await withTimeout(update.mutateAsync({ id, patch }), WAIT_MS).catch((error: unknown) => logger.warn('gym: the table was not saved in its workout', error));
    } else {
      id = await newWorkout(table, today);
      madeId.current = id;
      if (id) onCreated(id);
    }
    await prepareSession({ userId, workoutId: id, made: id !== null && id === madeId.current, table, mode, relax });
    router.push('/gym/session');
  };

  return { start, starting, goesOn: (workoutId) => halfwayOf(workoutId, kept) !== null };
}
