import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

import { createFriends, createTestDb } from './harness.ts';
import type { TestDb } from './harness.ts';

interface FeedRow {
  id: string;
  payload: Record<string, unknown>;
  kudos_count: number;
  has_kudoed: boolean;
  my_sticker: string | null;
  reactions: Record<string, number>;
}

interface StandingRow {
  user_id: string;
  week_start: string;
  planned: number;
  completed: number;
  excused: number;
  excused_days: number;
  avg_score: string | null;
}

/** A Monday well in the past, so nothing depends on today. */
const WEEK = '2026-06-01';
const day = (n: number) => `2026-06-0${1 + n}`;

describe('nota, stickers and the weekly league', () => {
  let t: TestDb;
  let diego: string;
  let alex: string;
  let stranger: string;

  const plan = async (user: string, date: string, completed: Record<string, unknown> | null = null) => {
    const [w] = await t.asUser<{ id: string }>(
      user,
      `insert into public.workouts (date, sport, title, duration_min, intensity) values ($1, 'run', 'Rodaje', 50, 'endurance') returning id`,
      [date],
    );
    if (completed) {
      await t.asUser(user, `update public.workouts set status = 'completed', completed = $2::jsonb where id = $1`, [w?.id, JSON.stringify(completed)]);
    }
    return w?.id ?? '';
  };
  const feedOf = (user: string) => t.asUser<FeedRow>(user, 'select * from public.list_feed(50)');
  const react = (user: string, event: string, sticker: string | null) =>
    t.asUser<{ react_to_event: string | null }>(user, 'select public.react_to_event($1, $2)', [event, sticker]);
  const standings = async (user: string, weeks = 1) => {
    const rows = await t.asUser<StandingRow & { week_start: string | Date }>(user, 'select * from public.week_standings($1, $2)', [WEEK, weeks]);
    return rows.map((r) => ({ ...r, week_start: r.week_start instanceof Date ? r.week_start.toISOString().slice(0, 10) : String(r.week_start).slice(0, 10) }));
  };

  before(async () => {
    t = await createTestDb();
    ({ a: diego, b: alex } = await createFriends(t, { email: 'diego@example.com', fullName: 'Diego' }, { email: 'alex@example.com', fullName: 'Álex' }));
    stranger = await t.createUser({ email: 'stranger@example.com', fullName: 'Extraño' });
  });

  after(async () => {
    await t.close();
  });

  test('the feed carries the nota of the session, read live', async () => {
    const id = await plan(alex, day(0), { durationMin: 50, avgHr: 140 });
    await t.asUser(diego, 'select public.set_workout_score($1, 10)', [id]);
    await t.asUser(alex, 'select public.set_workout_score($1, 92)', [id]);
    const [stored] = await t.asUser<{ completed: Record<string, unknown> }>(alex, 'select completed from public.workouts where id = $1', [id]);
    assert.deepEqual(stored?.completed, { durationMin: 50, avgHr: 140, score: 92 }, 'merged in place, and only by its owner');
    const item = (await feedOf(diego)).find((f) => f.payload['workoutId'] === id);
    assert.equal(item?.payload['score'], 92);
    await t.asUser(alex, `update public.workouts set completed = '{"durationMin":50,"score":70}'::jsonb where id = $1`, [id]);
    assert.equal((await feedOf(diego)).find((f) => f.payload['workoutId'] === id)?.payload['score'], 70);
    await t.asUser(alex, `update public.workouts set completed = '{"durationMin":50,"score":"mucho"}'::jsonb where id = $1`, [id]);
    assert.equal('score' in ((await feedOf(diego)).find((f) => f.payload['workoutId'] === id)?.payload ?? {}), false);
  });

  test('a feed session opens with its numbers for a full friend, without them for a summary one, never the notes', async () => {
    const [w] = await t.asUser<{ id: string }>(alex, `insert into public.workouts (date, start_time, sport, title, duration_min, intensity) values ($1, '07:00', 'run', 'Series', 60, 'threshold') returning id`, ['2026-05-20']);
    await t.asUser(alex, `update public.workouts set status = 'completed', completed = $2::jsonb where id = $1`, [w?.id, JSON.stringify({ durationMin: 58, avgHr: 162, rpe: 8, notes: 'privado', externalId: 'x' })]);
    await t.asUser(alex, 'update public.profiles set share_heart_rate = true where id = $1', [alex]);
    const event = (await feedOf(diego)).find((f) => f.payload['workoutId'] === w?.id);
    assert.ok(event);
    const open = async (user: string) => (await t.asUser<{ a: Record<string, unknown> | null }>(user, 'select public.get_feed_activity($1) as a', [event.id]))[0]?.a;
    assert.deepEqual(await open(diego), {
      eventId: event.id, actorId: alex, displayName: 'Álex', sport: 'run', date: '2026-05-20', title: 'Series', startTime: '07:00',
      intensity: 'threshold', plannedMin: 60, completed: { durationMin: 58, avgHr: 162, rpe: 8 },
    });
    await t.admin(`update public.profiles set visibility = 'summary' where id = $1`, [alex]);
    assert.deepEqual(await open(diego), { eventId: event.id, actorId: alex, displayName: 'Álex', sport: 'run', date: '2026-05-20', completed: { durationMin: 58 } });
    await t.admin(`update public.profiles set visibility = 'full' where id = $1`, [alex]);
    assert.equal(await open(stranger), null);
  });

  test('the route: whole for its owner, trimmed for a full friend, never for summary, busy or a stranger', async () => {
    const id = await plan(alex, '2026-05-21', { durationMin: 40, distanceM: 8000 });
    await t.admin(`insert into public.workout_routes (workout_id, user_id, polyline, shared_polyline, waypoints) values ($1, $2, 'WHOLE', 'TRIMMED', $3::jsonb)`, [id, alex, JSON.stringify(Array(9).fill([0, 0]))]);
    const event = (await feedOf(diego)).find((f) => f.payload['workoutId'] === id);
    assert.ok(event);
    const routeFor = async (user: string) =>
      (await t.asUser<{ a: { route?: string } | null }>(user, 'select public.get_feed_activity($1) as a', [event.id]))[0]?.a?.route ?? null;
    const table = (user: string) => t.asUser<{ polyline: string }>(user, 'select polyline from public.workout_routes where workout_id = $1', [id]);

    assert.equal(await routeFor(alex), 'WHOLE');
    assert.equal(await routeFor(diego), 'TRIMMED');
    assert.equal(await routeFor(stranger), null);
    for (const visibility of ['summary', 'busy']) {
      await t.admin(`update public.profiles set visibility = $2 where id = $1`, [alex, visibility]);
      assert.equal(await routeFor(diego), null, visibility);
      assert.equal(await routeFor(alex), 'WHOLE', 'its owner always sees it');
    }
    await t.admin(`update public.profiles set visibility = 'full' where id = $1`, [alex]);
    // A track that never leaves the start has nothing to share.
    await t.admin(`update public.workout_routes set shared_polyline = null where workout_id = $1`, [id]);
    assert.equal(await routeFor(diego), null);

    assert.deepEqual(await table(alex), [{ polyline: 'WHOLE' }]);
    assert.deepEqual(await table(diego), [], 'the table itself is only for its owner');
    await assert.rejects(
      t.asUser(alex, `update public.workout_routes set polyline = 'x' where workout_id = $1`, [id]),
      /permission denied/,
      'written only by the sync',
    );
    await t.asUser(alex, 'delete from public.workouts where id = $1', [id]);
    assert.deepEqual(await t.admin('select 1 from public.workout_routes where workout_id = $1', [id]), [], 'deleted with its workout');
  });

  test('a sticker is set, changed and removed; an old kudos is a clap', async () => {
    const [event] = await feedOf(diego);
    assert.ok(event);
    assert.equal((await react(diego, event.id, 'fire'))[0]?.react_to_event, 'fire');
    assert.equal((await react(alex, event.id, 'fire'))[0]?.react_to_event, 'fire');
    let item = (await feedOf(diego)).find((f) => f.id === event.id);
    assert.deepEqual([item?.my_sticker, item?.reactions, item?.kudos_count, item?.has_kudoed], ['fire', { fire: 2 }, 2, true]);

    await react(diego, event.id, 'crown');
    item = (await feedOf(diego)).find((f) => f.id === event.id);
    assert.deepEqual([item?.my_sticker, item?.reactions], ['crown', { fire: 1, crown: 1 }]);

    assert.equal((await react(diego, event.id, 'crown'))[0]?.react_to_event, null, 'the same sticker again removes it');
    await t.asUser(diego, 'select public.toggle_kudos($1)', [event.id]);
    assert.equal((await feedOf(diego)).find((f) => f.id === event.id)?.my_sticker, 'clap');

    await assert.rejects(react(diego, event.id, 'poop'), /Reacción no válida/);
    await assert.rejects(react(stranger, event.id, 'fire'), /Publicación no encontrada/);
  });

  test('week_standings counts planned sessions only, excuses injured days to their owner alone and hides busy friends', async () => {
    // Álex: Monday done above (nota unreadable), + one done with nota 80, one missed, one missed while injured.
    await plan(alex, day(1), { durationMin: 50, score: 80 });
    await plan(alex, day(2));
    await plan(alex, day(4));
    await t.asUser(alex, `insert into public.life_events (kind, title, start_date, end_date, severity) values ('injury', 'Rodilla', $1, $2, 2)`, [day(4), day(6)]);
    // An imported activity and a rest day are not part of the plan.
    await t.asService(
      `insert into public.workouts (user_id, date, sport, title, duration_min, intensity, status, source, external_id, completed)
       values ($1, $2, 'bike', 'Garmin ride', 90, 'endurance', 'completed', 'garmin', 'garmin:9', '{"durationMin":90}')`,
      [alex, day(3)],
    );
    await t.asUser(alex, `insert into public.workouts (date, sport, title, duration_min, intensity) values ($1, 'rest', 'Descanso', 0, 'recovery')`, [day(5)]);

    const rows = await standings(diego, 2);
    assert.equal(rows.length, 4, 'two people × two weeks');
    const alexWeek = (list: typeof rows) => {
      const r = list.find((s) => s.user_id === alex && s.week_start === WEEK);
      return [r?.planned, r?.completed, r?.excused, r?.excused_days, Number(r?.avg_score)];
    };
    assert.deepEqual(alexWeek(await standings(alex)), [4, 2, 1, 3, 80], 'my own injured days');
    assert.deepEqual(alexWeek(rows), [3, 2, 0, 0, 80], 'a friend never gets them, and what counts (3) is the same');
    const empty = rows.find((r) => r.user_id === diego && r.week_start === '2026-05-25');
    assert.deepEqual([empty?.planned, empty?.completed, empty?.avg_score], [0, 0, null]);

    assert.deepEqual((await standings(stranger)).map((r) => r.user_id), [stranger], 'only me and my friends');
    await t.admin(`update public.profiles set visibility = 'busy' where id = $1`, [alex]);
    assert.deepEqual((await standings(diego)).map((r) => r.user_id), [diego], 'a busy friend is not in the league');
    assert.equal((await standings(alex)).length, 2, 'but sees it');
  });
});
