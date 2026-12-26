/** The session of this phone alone (or with guests on it): read from the device, moved by its clock and kept after every change. */
import { onlineManager } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { useAuth } from '@/data/context';
import { SaveTimeoutError, withTimeout } from '@/data/offline/offlineSync';
import { useCompleteWorkout, useCreateWorkout, useProfile, useSaveExerciseLogs, useWorkouts } from '@/data/queries';
import { RepositoryError } from '@/data/repository';
import { toISODate } from '@/domain/dates';
import { exerciseById } from '@/domain/gym/catalogue';
import { soloPlan, type MemberId } from '@/domain/gym/pair';
import { reduce, resultsOf, startSession, stepOf, type LiveState, type SessionAction, type SessionEnv } from '@/domain/gym/session';
import { tableDraft, tableFromSteps } from '@/domain/gym/steps';
import { dueAction, parsePlan, parseState, reopen } from '@/domain/gym/sync';
import { toneFor } from '@/domain/gym/tone';
import type { CompletedData, UUID, Workout } from '@/domain/types';
import { useBuddyLook } from '@/features/buddy/buddyLook';
import { logger } from '@/lib/logger';

import { clearCurrentSession, readCurrentSession, saveCurrentSession, useDropMade, type CurrentSession, type SessionMode } from '../currentSession';
import { useTableInput } from '../useTableInput';
import type { Felt, SessionDriver, SessionPerson } from './driver';
import { readExplained } from './memory';
import { withSkippedPending } from './sessionModel';

const TICK_MS = 250;
/** Out of the app for longer than this, a set without a clock was not being done. */
const AWAY_MS = 10 * 60_000;
/** For each answer of the server while saving. */
const WAIT_MS = 10_000;
/** What the watch may have brought is worth a moment, not a wait. */
const LOOK_MS = 3_000;

interface Run {
  session: CurrentSession;
  env: SessionEnv;
  state: LiveState;
  /** The sets when the list was opened: what is skipped later was only left for another moment. */
  before?: LiveState['sets'];
}

export interface SoloDriver extends SessionDriver {
  mode: SessionMode;
  setMode: (mode: SessionMode) => void;
  sessionId: UUID | null;
  /** What was left to save the last time. */
  pending: Felt | null;
}

async function open(me: MemberId): Promise<Run | null> {
  const [session, known] = await Promise.all([readCurrentSession(me), readExplained(me)]);
  const plan = session && parsePlan(session.plan ?? soloPlan(me, session.table.items));
  if (!session || !plan?.members.includes(me)) return null;
  const env: SessionEnv = { plan, exercise: exerciseById };
  const now = Date.now();
  const saved = session.state ? parseState(env, session.state) : null;
  return { session, env, state: saved ? reopen(saved, now) : startSession(env, { phones: [me], calm: session.relax, known: { [me]: known }, now }) };
}

function moved({ session, env, state }: Run, action: SessionAction, at: number): LiveState {
  const next = reduce(env, state, action, at);
  const over = state.endedAt === null && next.endedAt !== null && action.type !== 'finish';
  return over && session.mode === 'list' ? withSkippedPending(env, next, at) : next;
}

/** What the clock does now, and since when. */
function dueNow({ session, env, state }: Run, me: MemberId, now: number): { action: SessionAction; at: number } | null {
  const action = dueAction(env, state, me, now);
  if (!action || session.mode !== 'list') return action && { action, at: now };
  const cursor = state.at[me]!;
  // In the list nobody watches the clock: only the athlete says a set is done, and the phone is in a pocket, so a rest
  // that ended long ago ended on time.
  return stepOf(env, state, me)?.kind === 'set' ? null : { action, at: cursor.startedAt + (cursor.sec ?? 0) * 1000 };
}

const exercisesOf = (items: readonly { exerciseId: string }[]): string => items.map((i) => i.exerciseId).join();
const isGone = (error: unknown): boolean => error instanceof RepositoryError && error.code === 'not_found';

export function useSoloDriver(): SoloDriver {
  const me = useAuth().session?.userId ?? '';
  const profile = useProfile().data;
  const look = useBuddyLook();
  const { settings, unwell } = useTableInput();
  const [run, setRun] = useState<Run | null | undefined>(undefined);
  /** Saved or thrown away: nothing is written on the device any more. */
  const closed = useRef(false);

  useEffect(() => {
    if (!me) return undefined;
    let alive = true;
    void open(me)
      .catch((error: unknown) => {
        logger.warn('gym: the session could not be read', error);
        return null;
      })
      .then((opened) => alive && setRun(opened));
    return () => {
      alive = false;
    };
  }, [me]);

  const apply = useCallback((action: SessionAction, at: number) => {
    setRun((r) => {
      const state = r && moved(r, action, at);
      return !r || !state || state === r.state ? r : { ...r, state };
    });
  }, []);
  const push = useCallback((action: SessionAction) => apply(action, Date.now()), [apply]);

  useEffect(() => {
    if (run && !closed.current) void saveCurrentSession({ ...run.session, state: run.state });
  }, [run]);

  useEffect(() => {
    if (!run || run.state.pausedAt !== null || run.state.endedAt !== null) return undefined;
    const timer = setInterval(() => {
      const due = dueNow(run, me, Date.now());
      if (due) apply(due.action, due.at);
    }, TICK_MS);
    return () => clearInterval(timer);
  }, [run, me, apply]);

  // In the list the phone waits in a pocket, perhaps until the whole table is done, and not everybody keeps to its minutes.
  const awayMs = run?.session.mode === 'list' ? Math.max(AWAY_MS, run.session.table.minutes * 2 * 60_000) : AWAY_MS;
  useEffect(() => {
    let leftAt: number | null = null;
    const subscription = AppState.addEventListener('change', (status) => {
      if (status === 'background') leftAt ??= Date.now();
      if (status !== 'active') return;
      if (leftAt !== null && Date.now() - leftAt > awayMs) apply({ type: 'pause' }, leftAt);
      leftAt = null;
    });
    return () => subscription.remove();
  }, [apply, awayMs]);

  // --- Saving ----------------------------------------------------------------------------------

  const [openedOn] = useState(() => toISODate(new Date()));
  const date = run ? toISODate(new Date(run.state.startedAt)) : openedOn;
  const day = useWorkouts({ from: date, to: date });
  const create = useCreateWorkout();
  const complete = useCompleteWorkout();
  const saveLogs = useSaveExerciseLogs();
  const drop = useDropMade();
  const creating = useRef<Promise<Workout> | null>(null);

  /** The workout of a session that started without coverage. */
  const makeWorkout = async (session: CurrentSession): Promise<Workout> => {
    // Without connection the request would wait, and make a second one later.
    if (!onlineManager.isOnline()) throw new RepositoryError('network', 'Sin conexión.');
    const draft = tableDraft(session.table, date);
    if (!creating.current) {
      const today = await withTimeout(day.refetch(), WAIT_MS);
      if (today.error) throw today.error;
      // An earlier attempt whose answer never came.
      const mine = exercisesOf(session.table.items);
      const twin = today.data?.find((w) => w.status === 'planned' && w.sport === draft.sport && w.title === draft.title && exercisesOf(tableFromSteps(w.steps, session.table.goal, w.durationMin)?.items ?? []) === mine);
      if (twin) return twin;
      creating.current = create.mutateAsync(draft);
    }
    try {
      return await withTimeout(creating.current, WAIT_MS);
    } catch (error) {
      if (!(error instanceof SaveTimeoutError)) creating.current = null;
      throw error;
    }
  };

  const finishWorkout = async (session: CurrentSession, data: CompletedData): Promise<UUID> => {
    if (session.workoutId) {
      const id = session.workoutId;
      const fresh = onlineManager.isOnline() ? await withTimeout(day.refetch(), LOOK_MS).catch(() => day) : day;
      const before = fresh.data?.find((w) => w.id === id)?.completed;
      // The watch got there first: its numbers stay.
      const byWatch = before?.source !== undefined && before.source !== 'manual';
      try {
        await complete.mutateAsync({ id, data: byWatch ? { ...before, ...(data.rpe === undefined ? {} : { rpe: data.rpe }) } : data });
        return id;
      } catch (error) {
        // Deleted meanwhile: what was done still counts.
        if (!isGone(error)) throw error;
      }
    }
    const workout = await makeWorkout(session);
    setRun((r) => r && { ...r, session: { ...r.session, workoutId: workout.id } });
    await complete.mutateAsync({ id: workout.id, data, workout });
    return workout.id;
  };

  const save = async (felt: Felt = {}, shown?: LiveState) => {
    if (!run) return null;
    const { session, env } = run;
    const state = shown ?? run.state;
    const { logs, minutes } = resultsOf(env, state, me);
    const keepLogs = (workoutId: UUID | null) => saveLogs.mutateAsync(logs.map((log) => ({ ...log, sessionId: session.id, workoutId, date })));
    let workoutId: UUID;
    try {
      const completedAt = new Date(state.endedAt ?? Date.now()).toISOString();
      workoutId = await finishWorkout(session, { durationMin: minutes, ...felt, source: 'manual', completedAt });
      await keepLogs(workoutId);
    } catch (error) {
      setRun((r) => r && { ...r, session: { ...r.session, pending: felt } });
      // At least the weights, which wait on the phone: saving again writes over them.
      await keepLogs(session.workoutId).catch((e: unknown) => logger.warn('gym: the exercises were not saved', e));
      throw error;
    }
    closed.current = true;
    await clearCurrentSession();
    return workoutId;
  };

  const leave = async () => {
    closed.current = true;
    await clearCurrentSession();
    if (run) void drop(run.session);
  };

  const setMode = (mode: SessionMode) =>
    setRun((r) => {
      if (!r || r.session.mode === mode) return r;
      const session = { ...r.session, mode };
      if (mode === 'list') return { ...r, session, before: r.state.sets };
      const back = r.session.mode === 'list' && r.state.endedAt === null;
      return { ...r, session, state: back ? withSkippedPending(r.env, r.state, Date.now(), r.before) : r.state };
    });

  const context = profile?.athleteContext;
  const tone = toneFor({ purpose: context?.purpose ?? null, aim: context?.aim ?? null, goal: run?.session.table.goal ?? settings.goal, settingsTone: settings.tone, unwell });
  const people: Record<MemberId, SessionPerson> = {
    [me]: { name: profile?.displayName.trim().split(/\s+/)[0] ?? '', look, tone, figure: settings.figure },
    ...Object.fromEntries((run?.session.guests ?? []).map(({ id, name, figure }) => [id, { name, look, tone: 'friend' as const, figure }])),
  };

  return {
    status: run === undefined ? 'loading' : run ? 'ready' : 'gone',
    env: run?.env ?? null,
    state: run?.state ?? null,
    me,
    people,
    sameRoom: false,
    connection: 'alone',
    now: Date.now,
    push,
    save,
    leave,
    mode: run?.session.mode ?? 'coach',
    setMode,
    sessionId: run?.session.id ?? null,
    pending: run?.session.pending ?? null,
  };
}
