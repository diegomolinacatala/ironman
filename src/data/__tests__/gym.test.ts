/// <reference types="jest" />
/** «Fuerza y movilidad» through both repositories: the demo's joint session and what is asked of Supabase. */
import type { LiveResult, MemberCard } from '@/domain/gym/live';
import { parseLiveSession } from '@/domain/gym/live';
import type { ExerciseLogDraft, GymSettings } from '@/domain/gym/types';

import { DEMO_USERS } from '../demo/ids';
import { subscribeGymLive, topicsForChange } from '../supabase/realtime';
import { createSupabaseRepository } from '../supabase/SupabaseRepository';
import { SUNDAY, resetStorage, signedInRepo, waitForTopic } from './demoTestUtils';
import { fakeClient } from './supabaseFake';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('../demo/rulesCoach', () => ({ runRulesCoach: jest.fn() }));

beforeEach(resetStorage);

const TODAY = '2026-10-25';
const SETTINGS: GymSettings = { goal: 'muscle', place: 'home', equipment: ['band', 'dumbbell'], minutes: 40, figure: 'woman', progress: true, tone: null };
const CARD: MemberCard = { name: 'Diego', look: '{}', tone: 'tough', goal: 'strength', level: 2, figure: 'man', excluded: ['jump-squat'], kg: { 'goblet-squat': 16 } };
const log = (reps: number, patch: Partial<ExerciseLogDraft> = {}): ExerciseLogDraft => ({
  sessionId: 's1', workoutId: null, date: TODAY, exerciseId: 'goblet-squat', sets: [{ reps, kg: 16 }], targetReps: 10, feel: 'ok', ...patch,
});
const result = (userId: string, reps = 10): LiveResult => ({
  userId, logs: [{ exerciseId: 'goblet-squat', sets: [{ reps }], targetReps: 10, feel: 'ok' }], durationMin: 41.6, sport: 'strength', completed: { rpe: 6 },
});

describe('demo', () => {
  it('keeps the settings and replaces the logs of a session sent twice', async () => {
    const repo = await signedInRepo();
    await expect(repo.getGymSettings()).resolves.toBeNull();
    await repo.saveGymSettings(SETTINGS);
    await expect(repo.getGymSettings()).resolves.toEqual(SETTINGS);
    await expect(repo.saveGymSettings({ ...SETTINGS, minutes: 0 })).rejects.toMatchObject({ code: 'validation' });

    await repo.saveExerciseLogs([log(8), log(9, { sessionId: 's0', date: '2026-10-20' })]);
    await repo.saveExerciseLogs([log(12)]);
    expect((await repo.listExerciseLogs()).map((l) => [l.sessionId, l.sets[0]?.reps])).toEqual([['s1', 12], ['s0', 9]]);
    expect(await repo.listExerciseLogs({ from: TODAY, to: TODAY })).toHaveLength(1);
    await expect(repo.saveExerciseLogs([log(-1)])).rejects.toMatchObject({ code: 'validation' });
    // The same exercise twice in a table is one row with all its sets; one without sets is not a log.
    await repo.saveExerciseLogs([log(5, { sessionId: 's2' }), log(6, { sessionId: 's2' }), log(1, { sessionId: 's2', exerciseId: 'plank', sets: [] })]);
    expect((await repo.listExerciseLogs()).filter((l) => l.sessionId === 's2').map((l) => l.sets.map((s) => s.reps))).toEqual([[5, 6]]);
    await repo.store.dispose();
  });

  it('a friend joins by themself, without a phone, and the host saves for both once', async () => {
    const repo = await signedInRepo();
    const planned = await repo.createWorkout({ date: TODAY, sport: 'strength', title: 'Fuerza en casa', durationMin: 30, intensity: 'endurance' });
    const live = await repo.createLive({ friendIds: [DEMO_USERS.alex], sameRoom: true, card: CARD, workoutId: planned.id });
    expect(live).toMatchObject({ status: 'lobby', version: 1, myWorkoutId: planned.id });
    expect(live.members.map((m) => m.status)).toEqual(['joined', 'invited']);
    const changed = jest.fn();
    const stop = repo.subscribeLive(live.id, changed);
    await waitForTopic(repo, 'gym');
    expect(changed).toHaveBeenCalled();
    stop();
    const alex = (await repo.getLive(live.id))?.members.find((m) => m.userId === DEMO_USERS.alex);
    expect(alex).toMatchObject({ status: 'joined', phone: false, card: { excluded: [] } });

    await expect(repo.finishLive(live.id, [result(DEMO_USERS.diego)])).rejects.toMatchObject({ code: 'conflict' });
    // Their coming in made the version read before it old.
    await expect(repo.putLive(live.id, 1, { status: 'live' })).rejects.toMatchObject({ code: 'conflict' });
    expect(await repo.putLive(live.id, 2, { status: 'live', plan: { slots: [] } })).toBe(3);
    await expect(repo.putLive(live.id, 2, { state: {} })).rejects.toMatchObject({ code: 'conflict' });
    expect(await repo.beatLive(live.id, true)).toMatchObject({ now: SUNDAY.getTime(), version: 3, status: 'live' });

    const done = await repo.finishLive(live.id, [result(DEMO_USERS.diego), result(DEMO_USERS.alex)]);
    expect(done?.status).toBe('done');
    await repo.finishLive(live.id, [result(DEMO_USERS.diego, 1)]);
    expect(await repo.getWorkout(planned.id)).toMatchObject({ status: 'completed', completed: { durationMin: 42, rpe: 6 } });
    expect(await repo.listExerciseLogs()).toMatchObject([{ sessionId: live.id, workoutId: planned.id, sets: [{ reps: 10 }] }]);
    expect(await repo.listMyLives()).toEqual([]);
    await repo.store.dispose();
  });

  it('the host keeps their part when a friend is not one any more; who left after saving asks again and nothing changes', async () => {
    const repo = await signedInRepo();
    const { diego, alex } = DEMO_USERS;
    const start = async () => {
      const { id } = await repo.createLive({ friendIds: [alex], sameRoom: true, card: CARD });
      await waitForTopic(repo, 'gym');
      await repo.putLive(id, 2, { status: 'live' });
      return id;
    };
    // Álex hosts and Diego, who has already left, had saved or not.
    const id = await start();
    const left = (finishedSelf: boolean) =>
      repo.store.update((db) => ({
        db: { ...db, gymLives: db.gymLives?.map((l) => ({ ...l, hostId: alex, members: l.members.map((m) => (m.userId === diego ? { ...m, status: 'left' as const, finishedSelf } : m)) })) },
        result: undefined,
      }));
    await left(true);
    const before = await repo.store.read();
    expect(await repo.finishLive(id, [result(diego), result(alex)])).toBeNull();
    expect(await repo.store.read()).toEqual(before);
    await left(false);
    await expect(repo.finishLive(id, [result(diego)])).rejects.toMatchObject({ code: 'not_found' });

    const next = await start();
    await repo.store.update((db) => ({ db: { ...db, friendships: [] }, result: undefined }));
    await repo.finishLive(next, [result(alex), result('nobody'), result(diego)]);
    const { exerciseLogs } = await repo.store.read();
    expect(exerciseLogs?.map((l) => [l.userId, l.sessionId])).toEqual([[diego, next]]);
    await repo.store.dispose();
  });

  it('only friends, one open session, and leaving as the host ends it', async () => {
    const repo = await signedInRepo(SUNDAY, 10_000);
    const create = (friendIds: string[]) => repo.createLive({ friendIds, sameRoom: false, card: CARD });
    await expect(create([])).rejects.toMatchObject({ code: 'validation' });
    await expect(create(['nobody'])).rejects.toMatchObject({ code: 'forbidden' });
    const first = await create([DEMO_USERS.alex]);
    const second = await create([DEMO_USERS.alex]);
    expect((await repo.listMyLives()).map((l) => l.id)).toEqual([second.id]);
    expect((await repo.getLive(first.id))?.status).toBe('cancelled');
    await repo.leaveLive(second.id);
    expect(await repo.getLive(second.id)).toMatchObject({ status: 'cancelled', members: [{ status: 'joined', card: null }, {}] });
    // One that had started is over, not cancelled, and its cards go.
    const third = await create([DEMO_USERS.alex]);
    await repo.putLive(third.id, 1, { status: 'live' });
    await create([DEMO_USERS.alex]);
    expect(await repo.getLive(third.id)).toMatchObject({ status: 'done', members: [{ card: null }, { card: null }] });
    await expect(repo.getLive('other')).resolves.toBeNull();
    await repo.store.dispose();
  });
});

describe('supabase', () => {
  const server = {
    id: 'l1', hostId: 'me', status: 'lobby', sameRoom: true, plan: null, state: null, version: 1, createdAt: '2026-12-27T10:00:00Z', myWorkoutId: null,
    members: [{ userId: 'me', displayName: 'Ana', avatarUrl: null, status: 'joined', card: CARD, phone: true, seenAt: 1, finishedAt: null }],
  };

  it('sends what the functions expect and reads their answers', async () => {
    const ok = (data: unknown) => ({ data, error: null });
    const { client, calls } = fakeClient({
      gym_settings: ok({ user_id: 'me', goal: 'fit', place: 'gym', equipment: ['band', 'sofa'], minutes: 30, figure: 'man', progress: false, tone: null }),
      exercise_logs: ok([{ id: 'x', session_id: 's1', workout_id: null, date: TODAY, exercise_id: 'plank', sets: [{ sec: 40, note: 1 }], target_reps: null, feel: 'hard', created_at: 'c' }]),
      'rpc:create_gym_live': ok(server),
      'rpc:put_gym_live': [ok(2), { data: null, error: { code: '23505', message: 'La sesión ha cambiado', hint: 'conflict' } }],
      'rpc:beat_gym_live': ok({ now: 5, version: 2, status: 'live', members: [{ userId: 'me', phone: true, seenAt: 4 }] }),
    });
    const repo = createSupabaseRepository({ client });
    await expect(repo.getGymSettings()).resolves.toMatchObject({ place: 'gym', equipment: ['band'], progress: false });
    await expect(repo.listExerciseLogs({ from: TODAY, to: TODAY })).resolves.toEqual([
      { id: 'x', sessionId: 's1', workoutId: null, date: TODAY, exerciseId: 'plank', sets: [{ sec: 40 }], targetReps: null, feel: 'hard', createdAt: 'c' },
    ]);
    await expect(repo.createLive({ friendIds: ['f'], sameRoom: true, card: CARD })).resolves.toEqual(server);
    expect(calls.at(-1)?.args).toEqual([{ p_friend_ids: ['f'], p_same_room: true, p_card: CARD, p_workout_id: null }]);
    await expect(repo.putLive('l1', 1, { state: { step: 1 } })).resolves.toBe(2);
    await expect(repo.putLive('l1', 1, { state: { step: 1 } })).rejects.toMatchObject({ code: 'conflict' });
    await expect(repo.beatLive('l1', true)).resolves.toMatchObject({ now: 5, members: [{ seenAt: 4 }] });
    await expect(repo.getLive('l1')).resolves.toBeNull();
    await expect(repo.listMyLives()).resolves.toEqual([]);
  });

  it('a card that does not say what is out is no card; a member that cannot be read is left out', () => {
    const { excluded: _excluded, ...unsafe } = CARD;
    const [me] = server.members;
    const live = parseLiveSession({ ...server, members: [{ ...me, card: unsafe }, { ...me, userId: 'b', card: { ...CARD, goal: 'fly' } }, 'junk'] });
    expect(live?.members.map((m) => m.card?.goal ?? null)).toEqual([null, 'fit']);
    expect(parseLiveSession({ ...server, status: 'x' })).toBeNull();
  });

  it('realtime: an invitation refreshes the sessions, and a beat is not a change', () => {
    expect(topicsForChange('notifications', { new: { type: 'gym_invite' } })).toEqual(['notifications', 'gym']);
    const handlers: Record<string, (payload: { new: object }) => void> = {};
    const channel = {
      on: (_event: string, { table, filter }: { table: string; filter: string }, fn: (payload: { new: object }) => void) => {
        handlers[`${table} ${filter}`] = fn;
        return channel;
      },
      subscribe: () => channel,
    };
    const removeChannel = jest.fn(async () => 'ok');
    const onChange = jest.fn();
    const stop = subscribeGymLive({ channel: () => channel, removeChannel } as never, 'l1', onChange);
    const member = handlers['gym_live_members live_id=eq.l1'];
    member?.({ new: { user_id: 'a', status: 'joined', seen_at: '1' } });
    member?.({ new: { user_id: 'a', status: 'joined', seen_at: '2' } });
    expect(onChange).toHaveBeenCalledTimes(1);
    member?.({ new: { user_id: 'a', status: 'left', seen_at: '2' } });
    handlers['gym_live id=eq.l1']?.({ new: {} });
    expect(onChange).toHaveBeenCalledTimes(3);
    stop();
    expect(removeChannel).toHaveBeenCalledWith(channel);
  });
});
