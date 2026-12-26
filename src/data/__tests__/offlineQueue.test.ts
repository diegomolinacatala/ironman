/**
 * The check-in and «Hecho» kept on the phone without connection: the persisted
 * queue, the save-or-queue decision and the flush. The demo repository never
 * fails, so the network errors here are simulated with a fake repository.
 */
import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import AsyncStorage from '@react-native-async-storage/async-storage';

import type { LiveResult, LiveSession } from '@/domain/gym/live';
import type { ExerciseLogDraft } from '@/domain/gym/types';
import type { CheckinDraft, CompletedData, DailyCheckin, Workout, WorkoutDraft } from '@/domain/types';
import { makeWorkout } from '@/domain/__tests__/fixtures';

import {
  acknowledgeLostOffline,
  checkinKey,
  completeKey,
  enqueueOffline,
  getLostOffline,
  getOfflineItems,
  loadOfflineQueue,
  markOfflineFailure,
  offlineWritesSettled,
  parseOfflineItems,
  removeOfflineKey,
  resetOfflineQueueForTests,
  storageKeyFor,
  type OfflineItem,
} from '../offline/offlineQueue';
import { withPendingCompletion, withPendingCompletions, withPendingFinish, withPendingLogs } from '../offline/pendingOverlay';
import { assertCheckinDraft } from '../demo/validation';
import { GIVE_UP_AFTER_MS, completionToSend, flushOfflineQueue, isRetryableError, saveOrQueue, type FlushRepo, type SentValue } from '../offline/offlineSync';
import { fromHttpStatus } from '../supabase/errors';
import { RepositoryError } from '../repository';

const ME = 'me';
const OTHER = 'someone-else';
const DRAFT: CheckinDraft = { date: '2026-11-26', sleepQuality: 4, sleepHours: 7.5, fatigue: 2, soreness: 2, stress: 2, motivation: 4, habits: {}, notes: null };
const DONE: CompletedData = { durationMin: 50, rpe: 4, feel: 4, source: 'manual', completedAt: '2026-11-26T07:30:00.000Z' };

const offline = () => new RepositoryError('network', 'Sin conexión. Revisa tu internet e inténtalo de nuevo.');

function checkinItem(draft: CheckinDraft = DRAFT) {
  return { kind: 'checkin' as const, key: checkinKey(draft.date), draft };
}

function completeItem(workoutId: string, data: CompletedData = DONE) {
  return { kind: 'complete' as const, key: completeKey(workoutId), workoutId, data };
}

/** A repository whose answers each test scripts (rejecting = no connection, refused…). */
function fakeRepo(workouts: Workout[] = []) {
  const server = new Map(workouts.map((w) => [w.id, w]));
  return {
    server,
    upsertCheckin: jest.fn(async (draft: CheckinDraft): Promise<DailyCheckin> => ({ ...draft, userId: ME })),
    getWorkout: jest.fn(async (id: string): Promise<Workout | null> => server.get(id) ?? null),
    saveExerciseLogs: jest.fn(async (_logs: ExerciseLogDraft[]): Promise<void> => undefined),
    finishLive: jest.fn(async (_id: string, _results: readonly LiveResult[]): Promise<LiveSession | null> => null),
    listWorkouts: jest.fn(async (): Promise<Workout[]> => [...server.values()]),
    createWorkout: jest.fn(async (draft: WorkoutDraft): Promise<Workout> => {
      const made = { ...makeWorkout({ id: `new${server.size}` }), ...draft, status: 'planned', completed: null } as Workout;
      server.set(made.id, made);
      return made;
    }),
    completeWorkout: jest.fn(async (id: string, data: CompletedData): Promise<Workout> => {
      const current = server.get(id);
      if (!current) throw new RepositoryError('not_found', 'Ese entreno ya no existe.');
      const done: Workout = { ...current, status: 'completed', completed: { source: 'manual', ...data } };
      server.set(id, done);
      return done;
    }),
  } satisfies FlushRepo & { server: Map<string, Workout> };
}

beforeEach(async () => {
  resetOfflineQueueForTests();
  await AsyncStorage.clear();
});

afterEach(() => {
  jest.useRealTimers();
});

describe('offline queue (persisted per account)', () => {
  test('one item per key: a newer check-in of the same day replaces the older one', async () => {
    await enqueueOffline(ME, checkinItem());
    await enqueueOffline(ME, checkinItem({ ...DRAFT, fatigue: 4 }));
    await enqueueOffline(ME, completeItem('w1'));
    const items = getOfflineItems(ME);
    expect(items.map((i) => i.key)).toEqual(['checkin:2026-11-26', 'complete:w1']);
    expect(items[0]?.kind === 'checkin' && items[0].draft.fatigue).toBe(4);
  });

  test('stored on the device under the account and read back after a restart', async () => {
    await enqueueOffline(ME, completeItem('w1'));
    await offlineWritesSettled();
    expect(parseOfflineItems(await AsyncStorage.getItem(storageKeyFor(ME)))).toHaveLength(1);
    resetOfflineQueueForTests();
    expect(getOfflineItems(ME)).toHaveLength(0);
    await loadOfflineQueue(ME);
    expect(getOfflineItems(ME).map((i) => i.key)).toEqual(['complete:w1']);
  });

  test("another account on the same phone never sees (or sends) the first one's items", async () => {
    await enqueueOffline(ME, checkinItem());
    await loadOfflineQueue(OTHER);
    expect(getOfflineItems(OTHER)).toHaveLength(0);
    expect(getOfflineItems(ME)).toHaveLength(0);
    await loadOfflineQueue(ME);
    expect(getOfflineItems(ME)).toHaveLength(1);
  });

  test('removing a key, and malformed storage is ignored', async () => {
    await enqueueOffline(ME, completeItem('w1'));
    await removeOfflineKey(ME, completeKey('w1'));
    expect(getOfflineItems(ME)).toHaveLength(0);
    await offlineWritesSettled();
    expect(await AsyncStorage.getItem(storageKeyFor(ME))).toBeNull();
    expect(parseOfflineItems('{oops')).toEqual([]);
    expect(parseOfflineItems(JSON.stringify([{ kind: 'complete', id: 'x' }, 3]))).toEqual([]);
  });
});

describe('saveOrQueue', () => {
  test('with connection it saves and drops an older copy waiting for the same day', async () => {
    await enqueueOffline(ME, checkinItem());
    const send = jest.fn(async () => 'saved');
    const outcome = await saveOrQueue({ userId: ME, item: checkinItem(), send, optimistic: () => 'optimistic' });
    expect(outcome).toEqual({ result: 'saved', queued: false });
    expect(getOfflineItems(ME)).toHaveLength(0);
  });

  test('without connection the change waits on the phone and the optimistic result comes back', async () => {
    const send = jest.fn(async (): Promise<string> => {
      throw offline();
    });
    const outcome = await saveOrQueue({ userId: ME, item: checkinItem(), send, optimistic: () => 'optimistic' });
    expect(outcome).toEqual({ result: 'optimistic', queued: true });
    expect(getOfflineItems(ME).map((i) => i.key)).toEqual(['checkin:2026-11-26']);
  });

  test('a refusal (validation, not found…) is thrown as before and nothing is queued', async () => {
    const send = jest.fn(async (): Promise<string> => {
      throw new RepositoryError('validation', 'Algún dato no es válido.');
    });
    await expect(saveOrQueue({ userId: ME, item: checkinItem(), send, optimistic: () => 'x' })).rejects.toMatchObject({ code: 'validation' });
    expect(getOfflineItems(ME)).toHaveLength(0);
  });

  test('when onlineManager already knows there is no connection, the request is not even tried', async () => {
    const send = jest.fn(async () => 'saved');
    const outcome = await saveOrQueue({ userId: ME, item: checkinItem(), send, optimistic: () => 'optimistic', isOnline: () => false });
    expect(outcome.queued).toBe(true);
    expect(send).not.toHaveBeenCalled();
  });

  test('a request that hangs (weak signal) is kept on the phone; if it lands later, the copy goes away', async () => {
    let land: (value: string) => void = () => undefined;
    const send = jest.fn(() => new Promise<string>((resolve) => (land = resolve)));
    const outcome = await saveOrQueue({ userId: ME, item: completeItem('w1'), send, optimistic: () => 'optimistic', timeoutMs: 5 });
    expect(outcome.queued).toBe(true);
    expect(getOfflineItems(ME)).toHaveLength(1);
    land('saved');
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(getOfflineItems(ME)).toHaveLength(0);
  });

  test('nothing to show while waiting (no optimistic base): the error is thrown, not hidden', async () => {
    const send = jest.fn(async (): Promise<string> => {
      throw offline();
    });
    await expect(saveOrQueue({ userId: ME, item: completeItem('w1'), send, optimistic: () => null })).rejects.toMatchObject({ code: 'network' });
    expect(getOfflineItems(ME)).toHaveLength(0);
  });
});

describe('completionToSend (a «Hecho» sent twice is safe)', () => {
  const planned = makeWorkout({ id: 'w1', sport: 'run', status: 'planned' });

  test('a planned session gets the queued «Hecho»', () => {
    expect(completionToSend(planned, DONE)).toEqual(DONE);
  });

  test('deleted meanwhile: nothing to send', () => {
    expect(completionToSend(null, DONE)).toBeNull();
  });

  test('this «Hecho» (or a newer one) already landed: nothing to send', () => {
    expect(completionToSend({ ...planned, status: 'completed', completed: DONE }, DONE)).toBeNull();
    const newer = { ...DONE, rpe: 6, completedAt: '2026-11-26T09:00:00.000Z' };
    expect(completionToSend({ ...planned, status: 'completed', completed: newer }, DONE)).toBeNull();
    const older = { ...DONE, completedAt: '2026-11-26T06:00:00.000Z' };
    expect(completionToSend({ ...planned, status: 'completed', completed: older }, DONE)).toEqual(DONE);
  });

  test('the watch got there first: its numbers stay, RPE, sensations and notes are added', () => {
    const watch: CompletedData = { durationMin: 52, avgHr: 141, distanceM: 10200, source: 'garmin', completedAt: '2026-11-26T08:00:00.000Z' };
    const queued = { ...DONE, notes: 'Piernas pesadas' };
    expect(completionToSend({ ...planned, status: 'completed', completed: watch }, queued)).toEqual({
      ...watch,
      rpe: 4,
      feel: 4,
      notes: 'Piernas pesadas',
    });
    const merged: CompletedData = { ...watch, rpe: 4, feel: 4, notes: 'Piernas pesadas' };
    expect(completionToSend({ ...planned, status: 'completed', completed: merged }, queued)).toBeNull();
  });
});

describe('the end of a joint session', () => {
  const result = (userId: string): LiveResult => ({ userId, logs: [{ exerciseId: 'plank', sets: [{ sec: 40 }], targetReps: null, feel: 'ok' }], durationMin: 40, sport: 'strength', completed: userId === ME ? { rpe: 7 } : {} });
  const finish = { liveId: 'l1', results: [result(ME), result(OTHER)], userId: ME, workoutId: null, date: '2026-11-26', completedAt: '2026-11-26T08:00:00.000Z' };
  const queue = () => enqueueOffline(ME, { kind: 'gym_finish', key: 'gym_finish:l1', finish });

  test('is sent whole, with the part of the friend', async () => {
    const repo = fakeRepo();
    await queue();
    expect(parseOfflineItems(JSON.stringify(getOfflineItems(ME)))).toHaveLength(1);
    expect(await flushOfflineQueue({ repo, userId: ME })).toEqual({ sent: 1, dropped: 0, remaining: 0 });
    expect(repo.finishLive).toHaveBeenCalledWith('l1', finish.results);
    expect(repo.saveExerciseLogs).not.toHaveBeenCalled();
  });

  test('if the session is not there any more, my part makes one workout, also when an answer is lost', async () => {
    const repo = fakeRepo();
    repo.finishLive.mockRejectedValue(new RepositoryError('not_found', 'Ya no está.'));
    repo.saveExerciseLogs.mockRejectedValueOnce(offline());
    repo.completeWorkout.mockRejectedValueOnce(offline());
    await queue();
    for (const remaining of [1, 1, 0]) expect((await flushOfflineQueue({ repo, userId: ME })).remaining).toBe(remaining);
    expect([...repo.server.values()]).toMatchObject([{ sport: 'strength', title: 'Fuerza', status: 'completed', completed: { rpe: 7, durationMin: 40, completedAt: finish.completedAt } }]);
    const [mine] = [...repo.server.keys()];
    expect(repo.saveExerciseLogs).toHaveBeenLastCalledWith([expect.objectContaining({ sessionId: 'l1', workoutId: mine, date: '2026-11-26', exerciseId: 'plank' })]);
  });

  test('while it waits, it shows as done', async () => {
    await enqueueOffline(ME, { kind: 'gym_finish', key: 'gym_finish:l1', finish: { ...finish, workoutId: 'w1' } });
    const items = getOfflineItems(ME);
    expect(withPendingCompletion(makeWorkout({ id: 'w1' }), items)).toMatchObject({ status: 'completed', completed: { rpe: 7 } });
    expect(withPendingLogs([], items)).toMatchObject([{ sessionId: 'l1', exerciseId: 'plank', date: '2026-11-26' }]);
    const live = { id: 'l1', members: [{ userId: ME, finishedAt: null }, { userId: OTHER, finishedAt: null }] } as unknown as LiveSession;
    expect(withPendingFinish(live, items, ME)!.members.map((m) => m.finishedAt !== null)).toEqual([true, false]);
  });
});

describe('flushOfflineQueue', () => {
  test('sends everything in order and empties the queue', async () => {
    const repo = fakeRepo([makeWorkout({ id: 'w1', sport: 'run' })]);
    await enqueueOffline(ME, checkinItem());
    await enqueueOffline(ME, completeItem('w1'));
    const sent: string[] = [];
    const result = await flushOfflineQueue({ repo, userId: ME, onSent: (item) => void sent.push(item.key) });
    expect(result).toEqual({ sent: 2, dropped: 0, remaining: 0 });
    expect(sent).toEqual(['checkin:2026-11-26', 'complete:w1']);
    expect(repo.upsertCheckin).toHaveBeenCalledWith(DRAFT);
    expect(repo.server.get('w1')?.status).toBe('completed');
    expect(getOfflineItems(ME)).toHaveLength(0);
  });

  test('still offline: stops at the first item and keeps everything, in order', async () => {
    const repo = fakeRepo([makeWorkout({ id: 'w1' })]);
    repo.upsertCheckin.mockRejectedValueOnce(offline());
    await enqueueOffline(ME, checkinItem());
    await enqueueOffline(ME, completeItem('w1'));
    const result = await flushOfflineQueue({ repo, userId: ME });
    expect(result).toEqual({ sent: 0, dropped: 0, remaining: 2 });
    expect(repo.getWorkout).not.toHaveBeenCalled();
    expect(getOfflineItems(ME).map((i) => i.key)).toEqual(['checkin:2026-11-26', 'complete:w1']);
  });

  test('a session deleted meanwhile is dropped without sending; a refused item too', async () => {
    const repo = fakeRepo([makeWorkout({ id: 'w2' })]);
    repo.completeWorkout.mockRejectedValueOnce(new RepositoryError('validation', 'Algún dato no es válido.'));
    await enqueueOffline(ME, completeItem('gone'));
    await enqueueOffline(ME, completeItem('w2'));
    const result = await flushOfflineQueue({ repo, userId: ME });
    expect(result).toEqual({ sent: 1, dropped: 1, remaining: 0 });
    expect(repo.completeWorkout).toHaveBeenCalledTimes(1);
    expect(getOfflineItems(ME)).toHaveLength(0);
  });

  test('sending the same «Hecho» twice (the first answer got lost) writes it once', async () => {
    const repo = fakeRepo([makeWorkout({ id: 'w1' })]);
    await repo.completeWorkout('w1', DONE);
    repo.completeWorkout.mockClear();
    await enqueueOffline(ME, completeItem('w1'));
    const onSent = jest.fn<(item: OfflineItem, value: SentValue) => void>();
    await flushOfflineQueue({ repo, userId: ME, onSent });
    expect(repo.completeWorkout).not.toHaveBeenCalled();
    // The screens still get the session as it is on the server.
    expect(onSent).toHaveBeenCalledWith(expect.objectContaining({ key: 'complete:w1' }), { kind: 'complete', workout: repo.server.get('w1') ?? null });
  });

  test('one flush at a time', async () => {
    const repo = fakeRepo();
    await enqueueOffline(ME, checkinItem());
    const [a, b] = await Promise.all([flushOfflineQueue({ repo, userId: ME }), flushOfflineQueue({ repo, userId: ME })]);
    expect(a).toBe(b);
    expect(repo.upsertCheckin).toHaveBeenCalledTimes(1);
  });
});

describe('what the phone never loses silently', () => {
  const unknown = () => new RepositoryError('unknown', 'Algo ha fallado.');

  test('every 5xx is "unavailable" (try later), never "unknown"', () => {
    for (const status of [500, 502, 503, 504, 520, 522, 524, 599]) {
      const error = fromHttpStatus(status, 'x');
      expect(error.code).toBe('unavailable');
      expect(isRetryableError(error)).toBe(true);
    }
    expect(fromHttpStatus(418, 'x').code).toBe('unknown');
  });

  test('an unknown failure keeps the item, the next ones still go, and it is counted', async () => {
    const repo = fakeRepo([makeWorkout({ id: 'w1' }), makeWorkout({ id: 'w2' })]);
    repo.completeWorkout.mockRejectedValueOnce(unknown());
    await enqueueOffline(ME, completeItem('w1'));
    await enqueueOffline(ME, completeItem('w2'));
    const result = await flushOfflineQueue({ repo, userId: ME });
    expect(result).toEqual({ sent: 1, dropped: 0, remaining: 1 });
    expect(repo.server.get('w2')?.status).toBe('completed');
    expect(getOfflineItems(ME)).toEqual([expect.objectContaining({ key: 'complete:w1', failures: 1 })]);
  });

  test('…and is given up on only after 5 failed flushes over more than a day, telling the athlete', async () => {
    const repo = fakeRepo([makeWorkout({ id: 'w1' })]);
    repo.completeWorkout.mockRejectedValue(unknown());
    const item = await enqueueOffline(ME, completeItem('w1'));
    const longAgo = new Date(Date.now() - GIVE_UP_AFTER_MS - 60_000);
    for (let i = 0; i < 3; i += 1) markOfflineFailure(ME, item.id, longAgo);
    expect((await flushOfflineQueue({ repo, userId: ME })).dropped).toBe(0);
    expect(getOfflineItems(ME)).toHaveLength(1);
    const last = await flushOfflineQueue({ repo, userId: ME });
    expect(last).toEqual({ sent: 0, dropped: 1, remaining: 0 });
    expect(getLostOffline()).toEqual([expect.objectContaining({ key: 'complete:w1', kind: 'complete' })]);
    acknowledgeLostOffline();
    expect(getLostOffline()).toEqual([]);
  });

  test('five quick failures do not give up (a hiccup of minutes is not enough)', async () => {
    const repo = fakeRepo([makeWorkout({ id: 'w1' })]);
    repo.completeWorkout.mockRejectedValue(unknown());
    await enqueueOffline(ME, completeItem('w1'));
    for (let i = 0; i < 7; i += 1) await flushOfflineQueue({ repo, userId: ME });
    expect(getOfflineItems(ME)).toHaveLength(1);
  });

  test('a value the server refuses fails in the form and is never queued', async () => {
    const send = jest.fn(async () => 'sent');
    await expect(
      saveOrQueue({
        validate: () => {
          throw new RepositoryError('validation', 'La duración debe estar entre 0 y 720 minutos.');
        },
        userId: ME,
        item: completeItem('w1', { ...DONE, durationMin: 900 }),
        send,
        optimistic: () => 'optimistic',
        isOnline: () => false,
      }),
    ).rejects.toMatchObject({ code: 'validation' });
    expect(send).not.toHaveBeenCalled();
    expect(getOfflineItems(ME)).toHaveLength(0);
  });

  test('check-in limits are the table\'s', () => {
    expect(() => assertCheckinDraft(DRAFT)).not.toThrow();
    expect(() => assertCheckinDraft({ ...DRAFT, sleepQuality: 6 as never })).toThrow(/1 a 5/);
    expect(() => assertCheckinDraft({ ...DRAFT, sleepHours: 17 })).toThrow(/0 a 16/);
    expect(() => assertCheckinDraft({ ...DRAFT, notes: 'x'.repeat(1001) })).toThrow(/1000/);
  });

  test('a queued «Hecho» keeps the moment it was done', async () => {
    const queued = await enqueueOffline(ME, { kind: 'complete', key: completeKey('w1'), workoutId: 'w1', data: { durationMin: 40 } }, new Date('2026-11-26T10:00:00.000Z'));
    expect(queued.kind === 'complete' && queued.data.completedAt).toBe('2026-11-26T10:00:00.000Z');
    // …so a copy that already landed is recognised and not sent again.
    const landed = makeWorkout({ id: 'w1', status: 'completed', completed: { source: 'manual', durationMin: 40, completedAt: '2026-11-26T10:00:05.000Z' } });
    expect(completionToSend(landed, queued.kind === 'complete' ? queued.data : {})).toBeNull();
  });

  test('a flush stops when the sync is over (another account signed in)', async () => {
    const repo = fakeRepo();
    await enqueueOffline(ME, checkinItem());
    const result = await flushOfflineQueue({ repo, userId: ME, stopped: () => true });
    expect(repo.upsertCheckin).not.toHaveBeenCalled();
    expect(result.remaining).toBe(1);
  });

  test('the flush of one account never answers for another', async () => {
    const repo = fakeRepo();
    await enqueueOffline(ME, checkinItem());
    await enqueueOffline(OTHER, checkinItem());
    const [mine, theirs] = await Promise.all([flushOfflineQueue({ repo, userId: ME }), flushOfflineQueue({ repo, userId: OTHER })]);
    expect(mine).not.toBe(theirs);
  });
});

describe('the queued «Hecho» laid over the screens', () => {
  const watch = (): Workout =>
    makeWorkout({ id: 'w1', status: 'completed', completed: { source: 'garmin', durationMin: 62, avgHr: 141, completedAt: '2026-11-26T09:00:00.000Z' } });
  const queued = (data: CompletedData): OfflineItem[] => [{ id: 'q', key: 'complete:w1', queuedAt: '2026-11-26T10:00:00.000Z', kind: 'complete', workoutId: 'w1', data }];

  test('the watch\'s numbers win; the queued one only adds RPE, sensations and notes', () => {
    const [shown] = withPendingCompletions([watch()], queued({ durationMin: 50, rpe: 6, feel: 4, source: 'manual' }));
    expect(shown?.completed).toMatchObject({ source: 'garmin', durationMin: 62, avgHr: 141, rpe: 6, feel: 4 });
    expect(withPendingCompletion(watch(), queued({ durationMin: 50, rpe: 6, source: 'manual' }))?.completed).toMatchObject({ durationMin: 62, rpe: 6 });
  });

  test('a «Hecho» that already landed shows the server\'s copy', () => {
    const landed = makeWorkout({ id: 'w1', status: 'completed', completed: { source: 'manual', durationMin: 50, completedAt: '2026-11-26T10:00:00.000Z' } });
    expect(withPendingCompletions([landed], queued({ durationMin: 45, source: 'manual', completedAt: '2026-11-26T09:59:00.000Z' }))[0]).toBe(landed);
  });

  test('a planned session shows as done', () => {
    const [shown] = withPendingCompletions([makeWorkout({ id: 'w1' })], queued({ durationMin: 50, source: 'manual' }));
    expect(shown?.status).toBe('completed');
  });
});
