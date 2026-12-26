import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import { useAuth, useRepository } from '@/data/context';
import { withTimeout } from '@/data/offline/offlineSync';
import { useFinishGymLive, useLeaveGymLive } from '@/data/queries';
import { toISODate } from '@/domain/dates';
import { exerciseById } from '@/domain/gym/catalogue';
import type { LiveResult } from '@/domain/gym/live';
import { coveredBy, reduce, resultsOf, type LiveState } from '@/domain/gym/session';
import type { SessionGuest } from '@/features/gym/currentSession';
import type { Felt, SessionDriver } from '@/features/gym/session/driver';
import { readExplained } from '@/features/gym/session/memory';
import { logger } from '@/lib/logger';

import { peopleOf, readSetup } from './liveModel';
import { LiveSync, LOADING_VIEW } from './liveSync';
import { liveStore } from './rejoin';

/** For the others to hear of the last press, or for a session that is not reached anyway. */
const SHORT_MS = 3_000;
const nothing = () => () => undefined;
const loading = () => LOADING_VIEW;

/** The session of several phones (docs/GYM.md §2): `LiveSync` with the life of the screen. `null` = there is none. */
export function useLiveDriver(liveId: string | null): SessionDriver {
  const repo = useRepository();
  const me = useAuth().session?.userId ?? '';
  const finish = useFinishGymLive();
  const leaveLive = useLeaveGymLive();
  const [guests, setGuests] = useState<SessionGuest[]>([]);

  const sync = useMemo(() => {
    if (!liveId || !me) return null;
    return new LiveSync({ repo, id: liveId, me, exercise: exerciseById, store: liveStore(me, liveId) });
  }, [repo, liveId, me]);
  const { status, env, state, live, connection } = useSyncExternalStore(sync?.subscribe ?? nothing, sync?.getView ?? loading, loading);

  useEffect(() => {
    if (!sync || !liveId) return undefined;
    let alive = true;
    void readSetup(liveId).then((setup) => alive && setup && setGuests(setup.guests));
    sync.start();
    // In the background nothing runs: the others see this phone go, and it reads again when it is back.
    const subscription = AppState.addEventListener('change', (now) => {
      if (now === 'background') sync.stop();
      else if (now === 'active') sync.start();
    });
    return () => {
      alive = false;
      subscription.remove();
      sync.stop();
    };
  }, [sync, liveId]);

  const ready = status === 'ready';
  useEffect(() => {
    if (!sync || !ready) return undefined;
    let alive = true;
    void readExplained(me).then((ids) => alive && sync.push({ type: 'known', member: me, ids }));
    return () => {
      alive = false;
    };
  }, [sync, ready, me]);

  const people = useMemo(() => (env && live ? peopleOf(env.plan, live, guests) : {}), [env, live, guests]);

  const save = async (felt: Felt = {}, shown?: LiveState) => {
    if (!sync) return;
    // The others hear the end before the session is closed.
    await withTimeout(sync.settled(), SHORT_MS).catch(() => undefined);
    const view = sync.getView();
    // What is on the summary, not what went on behind it.
    const last = shown ?? view.state;
    if (!view.live || !view.env || !last) return;
    const { live: session, env: running } = view;
    const over = reduce(running, last, { type: 'finish' }, sync.now());
    // Only the host can write down what somebody else did.
    const mine = session.hostId === me ? coveredBy(running.plan, over, me).filter((id) => session.members.some((m) => m.userId === id && m.status === 'joined')) : [me];
    const results = mine.flatMap((userId): LiveResult[] => {
      const { logs, minutes } = resultsOf(running, over, userId);
      if (logs.length === 0 && userId !== me) return [];
      const goal = session.members.find((m) => m.userId === userId)?.card?.goal;
      return [{ userId, logs, durationMin: minutes, sport: goal === 'mobility' ? 'mobility' : 'strength', completed: userId === me ? felt : {} }];
    });
    await finish.mutateAsync({
      liveId: session.id,
      results,
      userId: me,
      workoutId: session.myWorkoutId,
      date: toISODate(new Date(over.startedAt)),
      completedAt: new Date(over.endedAt ?? sync.now()).toISOString(),
      timeoutMs: view.connection === 'lost' ? SHORT_MS : undefined,
    });
    sync.forget();
  };

  const leave = async () => {
    if (!sync || !liveId) return;
    // Out of reach, the others see this phone go all the same.
    await withTimeout(leaveLive.mutateAsync(liveId), SHORT_MS).catch((error: unknown) => logger.warn('gym live: not left on the server', error));
    sync.forget();
  };

  return {
    status: sync ? status : 'gone',
    env,
    state,
    me,
    people,
    sameRoom: live?.sameRoom ?? true,
    connection,
    now: sync?.now ?? Date.now,
    push: sync?.push ?? (() => undefined),
    save,
    leave,
  };
}
