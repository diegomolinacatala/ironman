/** Fuerza y movilidad (20261227000100_gym.sql): settings, logs and joint sessions, and who can get at what. */
import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, test } from 'node:test';

import { GYM_GOALS } from '../../src/domain/gym/types.ts';
import { createTestDb, isoDay, pgError, readSupabaseFile } from './harness.ts';
import type { TestDb } from './harness.ts';

interface Member {
  userId: string;
  status: string;
  card: Record<string, unknown> | null;
  phone: boolean;
  seenAt: number | null;
  finishedAt: string | null;
}
interface Live {
  id: string;
  hostId: string;
  status: string;
  sameRoom: boolean;
  plan: unknown;
  state: unknown;
  version: number;
  myWorkoutId: string | null;
  members: Member[];
}

const CARD = { name: 'Ana', look: '{"body":"woman"}', tone: 'friend', goal: 'fit', level: 2, figure: 'woman', excluded: ['jump-squat'], kg: { 'goblet-squat': 12 } };
const SESSION = '11111111-1111-4111-8111-111111111111';
const log = (exerciseId: string, reps: number) => ({ exerciseId, sets: [{ reps, kg: 20 }], targetReps: 10, feel: 'ok' });

describe('gym', () => {
  let t: TestDb;
  let ana: string;
  let bea: string;
  let carl: string;
  let stranger: string;

  const befriend = (a: string, b: string) =>
    t.admin(`insert into public.friendships (requester_id, addressee_id, status, responded_at) values ($1, $2, 'accepted', now())`, [a, b]);
  const call = async <T>(user: string, sql: string, params: unknown[]): Promise<T> => {
    const [row] = await t.asUser<{ v: T }>(user, `select public.${sql} as v`, params);
    return row?.v as T;
  };
  const create = (user: string, friends: string[], workout: string | null = null, card: unknown = CARD) =>
    call<Live>(user, 'create_gym_live($1::uuid[], true, $2::jsonb, $3)', [friends, JSON.stringify(card), workout]);
  const join = (user: string, id: string, workout: string | null = null, card: unknown = CARD) =>
    call<Live>(user, 'join_gym_live($1, $2::jsonb, $3)', [id, JSON.stringify(card), workout]);
  const get = (user: string, id: string) => call<Live | null>(user, 'get_gym_live($1)', [id]);
  const list = (user: string) => call<Live[]>(user, 'list_gym_lives()', []);
  const leave = (user: string, id: string) => call<null>(user, 'leave_gym_live($1)', [id]);
  const put = (user: string, id: string, version: number, patch: unknown) => call<number>(user, 'put_gym_live($1, $2, $3::jsonb)', [id, version, JSON.stringify(patch)]);
  const beat = (user: string, id: string, phone: boolean) =>
    call<{ now: number; version: number; status: string; members: { userId: string; phone: boolean; seenAt: number }[] }>(user, 'beat_gym_live($1, $2)', [id, phone]);
  const finish = (user: string, id: string, results: unknown[]) => call<Live | null>(user, 'finish_gym_live($1, $2::jsonb)', [id, JSON.stringify(results)]);
  const result = (userId: string, reps = 10, extra: Record<string, unknown> = {}) => ({
    userId, logs: [log('goblet-squat', reps)], durationMin: 40, sport: 'strength', completed: { rpe: 6, feel: 4 }, ...extra,
  });
  const plan = async (user: string, sport = 'strength') => {
    const [row] = await t.asUser<{ id: string }>(
      user,
      `insert into public.workouts (date, sport, title, duration_min, intensity) values ($1, $2, 'Fuerza en casa', 30, 'endurance') returning id`,
      [isoDay(0), sport],
    );
    return row?.id ?? '';
  };
  const logsOf = (user: string) =>
    t.asUser<{ session_id: string; exercise_id: string; sets: { reps: number }[]; workout_id: string | null }>(user, 'select * from public.exercise_logs order by exercise_id');
  const workoutsOf = (user: string) =>
    t.asUser<{ id: string; status: string; sport: string; title: string; completed: Record<string, unknown> | null }>(user, 'select * from public.workouts order by created_at');
  /** Ana hosts, Bea is in and the session has started. */
  const started = async (workouts: { ana?: string; bea?: string } = {}) => {
    const live = await create(ana, [bea], workouts.ana ?? null);
    await join(bea, live.id, workouts.bea ?? null);
    await put(ana, live.id, 2, { status: 'live', plan: { slots: [] } });
    return live.id;
  };

  before(async () => {
    t = await createTestDb();
  });
  after(async () => {
    await t.close();
  });
  beforeEach(async () => {
    await t.admin('delete from auth.users');
    ana = await t.createUser({ email: 'ana@example.com', fullName: 'Ana' });
    bea = await t.createUser({ email: 'bea@example.com', fullName: 'Bea' });
    carl = await t.createUser({ email: 'carl@example.com', fullName: 'Carl' });
    stranger = await t.createUser({ email: 'x@example.com', fullName: 'Equis' });
    await befriend(ana, bea);
    await befriend(ana, carl);
  });

  test('settings: impossible values are refused', async () => {
    await t.asUser(ana, `insert into public.gym_settings (goal, place, equipment, minutes, figure, tone) values ('muscle', 'home', '{band,dumbbell}', 45, 'woman', 'tough')`);
    for (const sql of [`goal = 'win'`, `place = 'park'`, `equipment = '{sofa}'`, 'minutes = 0', `figure = 'x'`, `tone = 'calm'`]) {
      await assert.rejects(t.asUser(ana, `update public.gym_settings set ${sql}`), pgError({ code: '23514' }), sql);
    }
  });

  test('every goal of the app is accepted, in the settings and in the card', async () => {
    await t.asUser(ana, `insert into public.gym_settings (goal, place, minutes, figure) values ('fit', 'home', 30, 'woman')`);
    for (const goal of GYM_GOALS) {
      await t.asUser(ana, `update public.gym_settings set goal = '${goal}'`);
      const { id } = await create(ana, [bea], null, { ...CARD, goal });
      assert.equal((await get(ana, id))?.members[0]?.card?.goal, goal);
    }
  });

  test('logs: the same session sent twice is replaced, and nobody else sees it', async () => {
    const workout = await plan(ana);
    const save = (user: string, logs: unknown[]) =>
      call<null>(user, 'save_exercise_logs($1::jsonb)', [JSON.stringify(logs)]);
    const of = (reps: number, workoutId: string | null) => ({ ...log('goblet-squat', reps), sessionId: SESSION, workoutId, date: isoDay(0) });
    await save(ana, [of(8, workout), { ...of(5, workout), exerciseId: 'plank', sets: [{ sec: 40 }], targetReps: null, feel: null }]);
    await save(ana, [of(9, workout)]);
    assert.deepEqual((await logsOf(ana)).map((l) => [l.exercise_id, l.sets, l.workout_id]), [['goblet-squat', [{ reps: 9, kg: 20 }], workout], ['plank', [{ sec: 40 }], workout]]);
    // The same session id of another athlete is another log; somebody else's workout is not linked.
    await save(bea, [of(3, workout)]);
    assert.deepEqual((await logsOf(bea)).map((l) => [l.sets[0]?.reps, l.workout_id]), [[3, null]]);
    assert.equal((await logsOf(ana))[0]?.sets[0]?.reps, 9);
    await assert.rejects(t.asUser(ana, `update public.exercise_logs set feel = 'hard'`), pgError({ code: '42501' }));
    await assert.rejects(t.asUser(ana, `insert into public.exercise_logs (user_id, session_id, date, exercise_id, sets) values ($1, $1, now(), 'x', '[{}]')`, [ana]), pgError({ code: '42501' }));
    // Deleting the session keeps what was lifted.
    await t.asUser(ana, 'delete from public.workouts where id = $1', [workout]);
    assert.equal((await logsOf(ana)).length, 2);

    for (const sets of [[], [{ reps: -1 }], [{ reps: 'x' }], [{ note: 'me duele la rodilla' }], 'x', Array.from({ length: 21 }, () => ({ reps: 1 }))]) {
      await assert.rejects(save(ana, [{ ...of(1, null), sets }]), pgError({ hint: 'validation' }), JSON.stringify(sets));
    }
    await assert.rejects(save(ana, Array.from({ length: 61 }, () => of(1, null))), pgError({ hint: 'validation' }));
    await assert.rejects(save(ana, [{ ...of(1, null), date: 'ayer' }]), pgError({ hint: 'validation' }));
    await assert.rejects(save(ana, [{ ...of(1, null), exerciseId: '<script>' }]), pgError({ code: '23514' }));
  });

  test('create: only real friends, 1 to 3, with nobody blocked', async () => {
    const live = await create(ana, [bea, carl]);
    assert.equal(live.status, 'lobby');
    assert.deepEqual(live.members.map((m) => [m.userId, m.status]), [[ana, 'joined'], [bea, 'invited'], [carl, 'invited']]);
    const notes = await t.asUser<{ type: string; data: { url: string } }>(bea, `select type, data from public.notifications where type = 'gym_invite'`);
    assert.deepEqual(notes.map((n) => n.data.url), [`/gym/live/${live.id}`]);

    for (const friends of [[], [bea, bea], [bea, null], [bea, carl, stranger, ana]] as string[][]) {
      await assert.rejects(create(ana, friends), pgError({ hint: 'validation' }));
    }
    for (const friends of [[stranger], [bea, stranger], [ana]]) await assert.rejects(create(ana, friends), pgError({ hint: 'forbidden' }));
    await t.admin(`insert into public.friendships (requester_id, addressee_id) values ($1, $2)`, [stranger, ana]);
    await assert.rejects(create(ana, [stranger]), pgError({ hint: 'forbidden' }), 'a request is not a friend');
    await t.asUser(bea, 'select public.block_user($1)', [carl]);
    await assert.rejects(create(ana, [bea, carl]), pgError({ hint: 'forbidden' }), 'two guests who blocked each other');
    await create(ana, [bea]);
    await assert.rejects(t.asAnon('select public.list_gym_lives()'), pgError({ code: '42501' }));
  });

  test('one open session per host, expired ones are over and old ones go', async () => {
    const first = await create(ana, [bea]);
    const second = await create(ana, [bea]);
    assert.equal((await get(ana, first.id))?.status, 'cancelled');
    assert.deepEqual((await list(bea)).map((l) => l.id), [second.id]);

    await t.admin(`update public.gym_live set created_at = now() - interval '13 hours' where id = $1`, [second.id]);
    assert.equal((await get(bea, second.id))?.status, 'cancelled');
    assert.deepEqual([await list(ana), await list(bea)], [[], []]);
    await assert.rejects(join(bea, second.id), pgError({ hint: 'conflict' }));
    await assert.rejects(put(ana, second.id, 1, { status: 'live' }), pgError({ hint: 'conflict' }));

    await t.admin(`update public.gym_live set created_at = now() - interval '31 days' where id = $1`, [first.id]);
    await create(ana, [bea]);
    assert.equal((await t.admin('select 1 from public.gym_live where id = $1', [first.id])).length, 0);

    await t.admin(`insert into public.gym_live (host_id, same_room, status) select $1, true, 'cancelled' from generate_series(1, 20)`, [ana]);
    await assert.rejects(create(ana, [bea]), pgError({ hint: 'rate_limited' }));
  });

  test('the card: seen only by who has joined, rebuilt from known fields, gone when its owner leaves', async () => {
    const { id } = await create(ana, [bea, carl], null, { ...CARD, injury: 'rodilla', notes: 'me duele' });
    const invited = await get(bea, id);
    assert.deepEqual(invited?.members.map((m) => m.card), [null, null, null]);
    assert.equal(invited?.plan, null);
    assert.deepEqual((await t.asUser<{ user_id: string }>(bea, 'select user_id from public.gym_live_members')).map((m) => m.user_id), [bea]);
    assert.deepEqual(await t.asUser(bea, 'select * from public.gym_live'), []);

    const joined = await join(bea, id);
    assert.deepEqual(joined.members.find((m) => m.userId === ana)?.card, CARD);
    assert.equal((await t.asUser(bea, 'select card from public.gym_live_members')).length, 3);
    assert.equal((await t.asUser(bea, 'select id from public.gym_live')).length, 1);
    await assert.rejects(t.asUser(bea, 'select workout_id from public.gym_live_members'), pgError({ code: '42501' }));

    await leave(bea, id);
    assert.equal(await get(bea, id), null);
    assert.deepEqual((await get(ana, id))?.members.map((m) => [m.status, m.card !== null]), [['joined', true], ['left', false], ['invited', false]]);
    assert.equal((await join(bea, id)).members.length, 3, 'who left can come back');

    for (const bad of [null, [], { ...CARD, name: '' }, { ...CARD, look: {} }, { ...CARD, level: 4 }, { ...CARD, goal: null }, { ...CARD, excluded: ['Me duele la rodilla'] }, { ...CARD, excluded: undefined },
      { ...CARD, kg: { 'goblet-squat': 'x' } }, { ...CARD, look: 'x'.repeat(2001) }, { ...CARD, excluded: Array.from({ length: 900 }, () => 'goblet-squat') }]) {
      await assert.rejects(join(carl, id, null, bad), pgError({ hint: 'validation' }), JSON.stringify(bad)?.slice(0, 80));
    }
  });

  test('the members come with the host first and then as they came in', async () => {
    const { id } = await create(ana, [bea, carl]);
    const order = async () => (await get(ana, id))?.members.map((m) => m.userId);
    assert.deepEqual(await order(), [ana, bea, carl], 'nobody in yet: by name');
    await join(carl, id);
    assert.deepEqual(await order(), [ana, carl, bea]);
    await join(bea, id);
    await join(carl, id);
    assert.deepEqual(await order(), [ana, carl, bea], 'a new card keeps the place');
    await leave(carl, id);
    await join(carl, id);
    assert.deepEqual(await order(), [ana, bea, carl], 'who comes back is the last one');
  });

  test('a stranger gets nothing', async () => {
    const id = await started();
    assert.equal(await get(stranger, id), null);
    assert.deepEqual(await list(stranger), []);
    assert.deepEqual(await t.asUser(stranger, 'select live_id from public.gym_live_members'), []);
    assert.deepEqual(await t.asUser(stranger, 'select id from public.gym_live'), []);
    for (const attack of [() => join(stranger, id), () => leave(stranger, id), () => put(stranger, id, 2, { state: {} }), () => beat(stranger, id, true), () => finish(stranger, id, [result(stranger)])]) {
      await assert.rejects(attack(), pgError({ hint: 'not_found' }));
    }
    await assert.rejects(t.asUser(bea, `update public.gym_live set status = 'done'`), pgError({ code: '42501' }));
    await assert.rejects(t.asUser(bea, `insert into public.gym_live_members (live_id, user_id, status) values ($1, $2, 'joined')`, [id, stranger]), pgError({ code: '42501' }));
  });

  test('who declined is out for good, and who never answered cannot write', async () => {
    const { id } = await create(ana, [bea, carl]);
    await leave(bea, id);
    assert.equal(await get(bea, id), null);
    for (const attack of [() => join(bea, id), () => put(bea, id, 1, { state: {} }), () => beat(bea, id, true), () => put(carl, id, 1, { state: {} }), () => beat(carl, id, true)]) {
      await assert.rejects(attack(), pgError({ hint: 'not_found' }));
    }
    await put(ana, id, 1, { status: 'live' });
    await assert.rejects(join(carl, id), pgError({ hint: 'conflict' }), 'they started without Carl');
    assert.deepEqual(await list(carl), []);
  });

  test('an ex-friend is out, in both directions, and a block takes out who blocks', async () => {
    const id = await started();
    await t.asUser(bea, 'delete from public.friendships');
    assert.equal(await get(bea, id), null);
    assert.deepEqual((await get(ana, id))?.members.map((m) => m.userId), [ana]);
    await assert.rejects(join(bea, id), pgError({ hint: 'not_found' }));
    await finish(ana, id, [result(bea)]);
    assert.deepEqual(await workoutsOf(bea), []);

    await befriend(ana, bea);
    const group = await create(ana, [bea, carl]);
    await join(bea, group.id);
    await join(carl, group.id);
    await t.asUser(bea, 'select public.block_user($1)', [carl]);
    assert.equal(await get(bea, group.id), null);
    assert.deepEqual((await get(carl, group.id))?.members.map((m) => m.userId), [ana, carl]);
  });

  test('put: compare-and-set, and only the host changes more than the state', async () => {
    const live = await create(ana, [bea]);
    await join(bea, live.id);
    assert.equal(await put(ana, live.id, 2, { plan: { slots: [1] }, sameRoom: false }), 3);
    await assert.rejects(put(ana, live.id, 2, { state: { step: 1 } }), pgError({ hint: 'conflict' }), 'stale');
    assert.equal(await put(bea, live.id, 3, { state: { step: 1 } }), 4);
    for (const patch of [{ plan: {} }, { status: 'cancelled' }, { sameRoom: true }, { state: {}, plan: null }]) {
      await assert.rejects(put(bea, live.id, 4, patch), pgError({ hint: 'forbidden' }), JSON.stringify(patch));
    }
    for (const patch of [{}, [], { hostId: bea }, { status: 'done' }, { status: null }, { sameRoom: 'yes' }, { state: 'x'.repeat(33_000) }, { plan: 'x'.repeat(66_000) }]) {
      await assert.rejects(put(ana, live.id, 4, patch), pgError({ hint: 'validation' }), JSON.stringify(patch).slice(0, 40));
    }
    const seen = await get(bea, live.id);
    assert.deepEqual([seen?.plan, seen?.state, seen?.sameRoom, seen?.version], [{ slots: [1] }, { step: 1 }, false, 4]);
    await put(ana, live.id, 4, { status: 'live', state: null });
    assert.equal((await get(bea, live.id))?.state, null);
    await assert.rejects(put(ana, live.id, 5, { status: 'lobby' }), pgError({ hint: 'validation' }));
    await put(ana, live.id, 5, { status: 'done' });
    await assert.rejects(put(bea, live.id, 6, { state: {} }), pgError({ hint: 'conflict' }), 'over');
  });

  test('beat: the clock of the server and who is there', async () => {
    const id = await started();
    const before = Date.now();
    const answer = await beat(bea, id, true);
    assert.ok(Math.abs(answer.now - before) < 5000);
    assert.deepEqual([answer.version, answer.status], [3, 'live']);
    const mine = answer.members.find((m) => m.userId === bea);
    assert.ok(mine?.phone && answer.now - mine.seenAt < 1000);
    assert.equal(answer.members.find((m) => m.userId === ana)?.phone, false);
  });

  test('finish: the host saves for who joined, once, on the planned session or a new one', async () => {
    const planned = await plan(bea);
    const id = await started({ bea: planned });
    const after1 = await finish(ana, id, [result(ana), result(bea, 8, { completed: { rpe: 5, feel: 3, notes: 'palabras de otra persona' } })]);
    assert.equal(after1?.status, 'done');
    assert.ok(after1?.members.every((m) => m.finishedAt));
    const [hers] = await workoutsOf(bea);
    assert.deepEqual([hers?.id, hers?.status, hers?.completed?.rpe, hers?.completed?.durationMin, hers?.completed?.notes], [planned, 'completed', 5, 40, undefined]);
    assert.deepEqual((await logsOf(bea)).map((l) => [l.session_id, l.sets[0]?.reps, l.workout_id]), [[id, 8, planned]]);
    const mine = await workoutsOf(ana);
    assert.deepEqual(mine.map((w) => [w.id, w.status, w.sport, w.title]), [[after1?.myWorkoutId, 'completed', 'strength', 'Fuerza']]);

    await finish(ana, id, [result(ana, 1), result(bea, 1)]);
    assert.equal((await workoutsOf(ana)).length, 1);
    assert.deepEqual([(await logsOf(ana))[0]?.sets[0]?.reps, (await logsOf(bea))[0]?.sets[0]?.reps], [10, 8], 'sent twice changes nothing');
    assert.deepEqual(await list(ana), []);

    // Bea's own numbers win over the host's.
    await finish(bea, id, [result(bea, 12, { completed: { rpe: 9, feel: 2, notes: 'Bien' } })]);
    assert.equal((await logsOf(bea))[0]?.sets[0]?.reps, 12);
    const own = await workoutsOf(bea);
    assert.deepEqual([own.length, own[0]?.completed?.rpe, own[0]?.completed?.notes], [1, 9, 'Bien']);
  });

  test('finish: what a member saved first stays, also what their phone saved apart', async () => {
    const id = await started();
    await finish(bea, id, [result(bea, 12, { sport: 'mobility' })]);
    assert.equal((await get(ana, id))?.status, 'live', 'Ana is still at it');
    await finish(ana, id, [result(ana), result(bea, 1)]);
    assert.equal((await logsOf(bea))[0]?.sets[0]?.reps, 12);
    assert.deepEqual((await workoutsOf(bea)).map((w) => [w.title, w.completed?.rpe]), [['Movilidad', 6]]);

    const planned = await plan(bea);
    const next = await started({ bea: planned });
    await call(bea, 'save_exercise_logs($1::jsonb)', [JSON.stringify([{ ...log('goblet-squat', 15), sessionId: next, workoutId: planned, date: isoDay(0) }])]);
    await t.asUser(bea, `update public.workouts set status = 'completed', completed = '{"source":"garmin","avgHr":120,"durationMin":33}' where id = $1`, [planned]);
    await finish(ana, next, [result(bea, 1)]);
    assert.equal((await logsOf(bea)).find((l) => l.session_id === next)?.sets[0]?.reps, 15);
    const done = async () => (await workoutsOf(bea)).find((w) => w.id === planned)?.completed;
    assert.deepEqual(await done(), { source: 'garmin', avgHr: 120, durationMin: 33 });
    await finish(bea, next, [result(bea, 15)]);
    assert.deepEqual(await done(), { source: 'garmin', avgHr: 120, durationMin: 33, rpe: 6, feel: 4 }, 'the watch keeps its numbers');
  });

  test('finish: nobody writes for others, nor for who is not in', async () => {
    const { id } = await create(ana, [bea, carl]);
    await join(bea, id);
    await assert.rejects(finish(ana, id, [result(ana)]), pgError({ hint: 'conflict' }), 'not started');
    await put(ana, id, 2, { status: 'live' });
    await assert.rejects(finish(bea, id, [result(ana)]), pgError({ hint: 'forbidden' }));
    await assert.rejects(finish(bea, id, [result(bea), result(carl)]), pgError({ hint: 'forbidden' }));
    await assert.rejects(finish(carl, id, [result(carl)]), pgError({ hint: 'not_found' }));
    assert.deepEqual(await workoutsOf(bea), [], 'a refused call saves nothing');

    for (const extra of [{ durationMin: 721 }, { durationMin: null }, { sport: 'run' }, { completed: { rpe: 11 } }, { completed: { feel: 'x' } }, { completed: null }, { logs: null }, { logs: [1] }, { logs: [{ exerciseId: 'plank', sets: [{ sec: -1 }] }] }, { junk: 'x'.repeat(140_000) }]) {
      await assert.rejects(finish(ana, id, [result(ana, 10, extra)]), pgError({ hint: 'validation' }), JSON.stringify(extra).slice(0, 60));
    }
    // Carl never joined: he is left out and Ana's own part is still saved.
    await finish(ana, id, [result(carl), result(stranger), result('guest:1'), result(ana)]);
    for (const who of [carl, stranger]) assert.deepEqual([await workoutsOf(who), await logsOf(who)], [[], []]);
    assert.equal((await workoutsOf(ana)).length, 1);
  });

  test('somebody else\'s session, one of another sport or one already done cannot be brought', async () => {
    const hers = await plan(bea);
    await assert.rejects(create(ana, [bea], hers), pgError({ hint: 'not_found' }));
    await assert.rejects(create(ana, [bea], await plan(ana, 'run')), pgError({ hint: 'not_found' }));
    const { id } = await create(ana, [bea]);
    const mine = await plan(ana);
    await assert.rejects(join(bea, id, mine), pgError({ hint: 'not_found' }));
    await t.asUser(bea, `update public.workouts set status = 'completed' where id = $1`, [hers]);
    await assert.rejects(join(bea, id, hers), pgError({ hint: 'not_found' }));
  });

  test('when the host leaves it is over, and what was done can still be saved', async () => {
    const id = await started();
    await leave(ana, id);
    assert.equal((await get(bea, id))?.status, 'done');
    await finish(bea, id, [result(bea)]);
    await finish(ana, id, [result(ana)]);
    assert.deepEqual([(await workoutsOf(bea)).length, (await workoutsOf(ana)).length], [1, 1]);
    const lobby = await create(ana, [bea]);
    await leave(ana, lobby.id);
    assert.equal((await get(ana, lobby.id))?.status, 'cancelled');
  });

  test('who saved and then left may ask again: nothing changes, and nothing else is open to them', async () => {
    const id = await started();
    await finish(bea, id, [result(bea, 12)]);
    await leave(bea, id);
    const before = await get(ana, id);
    assert.equal(await finish(bea, id, [result(bea, 1), result(ana)]), null);
    assert.deepEqual([await get(ana, id), (await workoutsOf(ana)).length, (await workoutsOf(bea)).length], [before, 0, 1]);
    assert.equal((await logsOf(bea))[0]?.sets[0]?.reps, 12);
    assert.equal(await get(bea, id), null);
    await assert.rejects(put(bea, id, before?.version ?? 0, { state: {} }), pgError({ hint: 'not_found' }));

    const next = await started();
    await leave(bea, next);
    await assert.rejects(finish(bea, next, [result(bea)]), pgError({ hint: 'not_found' }), 'left without saving');
  });

  test('the host keeps their part and that of the others when a friendship ended meanwhile', async () => {
    const { id } = await create(ana, [bea, carl]);
    await join(bea, id);
    await join(carl, id);
    await put(ana, id, 3, { status: 'live' });
    await t.admin('delete from public.friendships where addressee_id = $1', [carl]);
    await finish(ana, id, [result(carl), result(bea), result(ana)]);
    assert.deepEqual([(await workoutsOf(ana)).length, (await workoutsOf(bea)).length, (await workoutsOf(carl)).length], [1, 1, 0]);
  });

  test('another session of the host does not take the friend\'s unsaved part away', async () => {
    const id = await started();
    await finish(ana, id, [result(ana)]);
    const lobby = await create(ana, [bea]);
    const seen = await get(bea, id);
    assert.equal(seen?.status, 'done');
    assert.deepEqual(seen?.members.map((m) => m.card), [null, null], 'the cards are gone');
    await finish(bea, id, [result(bea)]);
    assert.equal((await logsOf(bea)).length, 1);
    await create(ana, [bea]);
    assert.equal((await get(ana, lobby.id))?.status, 'cancelled', 'one that never started');
  });

  test('the card of the host goes when they leave, before or after starting', async () => {
    const id = await started();
    await leave(ana, id);
    const { id: lobby } = await create(ana, [carl]);
    await join(carl, lobby);
    await leave(ana, lobby);
    for (const [user, live] of [[bea, id], [carl, lobby]] as const) {
      assert.equal((await get(user, live))?.members.find((m) => m.userId === ana)?.card, null);
      assert.deepEqual(await t.asUser(user, 'select card from public.gym_live_members where user_id = $1 and live_id = $2', [ana, live]), [{ card: null }]);
    }
  });

  test('a start prepared before somebody came in is refused; a new card changes nothing', async () => {
    const live = await create(ana, [bea, carl]);
    await join(bea, live.id);
    const read = await get(ana, live.id);
    await join(bea, live.id);
    assert.equal((await get(ana, live.id))?.version, read?.version);
    await join(carl, live.id);
    await assert.rejects(put(ana, live.id, read?.version ?? 0, { status: 'live', plan: {} }), pgError({ hint: 'conflict' }));
  });

  test('an invitation that outlived the friendship cannot be accepted', async () => {
    const { id } = await create(ana, [bea]);
    // As when both happen at the same instant and the trigger does not see the invitation.
    await t.admin('alter table public.friendships disable trigger user');
    await t.admin('delete from public.friendships where addressee_id = $1', [bea]);
    await t.admin('alter table public.friendships enable trigger user');
    await assert.rejects(join(bea, id), pgError({ hint: 'not_found' }));
  });

  test('running the migration again changes nothing', async () => {
    const id = await started();
    await t.db.exec(readSupabaseFile('migrations/20261227000100_gym.sql'));
    assert.equal((await get(bea, id))?.status, 'live');
  });
});
