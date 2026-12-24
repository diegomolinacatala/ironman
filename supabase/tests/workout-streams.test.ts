import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

import { createFriends, createTestDb } from './harness.ts';
import type { TestDb } from './harness.ts';

type Json = Record<string, unknown>;

const STREAMS = { stepS: 10, speedMps: [3, null, 3.1], totals: { elapsedS: 30 }, splits: [], laps: [], speedZones: { seconds: [30, 0, 0, 0, 0], bounds: [3.2, 3.5, 3.8, 4] } };
const HEART = { bpm: [140, null, 150], avg: 145, min: 140, max: 150, splits: [], laps: [], zones: { seconds: [0, 30, 0, 0, 0], bounds: [130, 150, 160, 170] } };

describe('a session along its time', () => {
  let t: TestDb;
  let diego: string;
  let alex: string;
  let stranger: string;

  /** A finished session of alex with its series, as the watch sync leaves it. */
  const session = async (date: string, seconds: number, completed: Json = {}) => {
    const [w] = await t.asUser<{ id: string }>(alex, `insert into public.workouts (date, sport, title, duration_min, intensity) values ($1, 'run', 'Rodaje', 50, 'endurance') returning id`, [date]);
    const id = w?.id ?? '';
    const data = { source: 'garmin', externalId: `a-${date}`, durationMin: 50, avgHr: 145, maxHr: 150, decouplingPct: 3, hrDriftBpm: 4, tss: 60, ...completed };
    await t.asUser(alex, `update public.workouts set status = 'completed', completed = $2::jsonb where id = $1`, [id, JSON.stringify(data)]);
    await t.admin(`insert into public.workout_streams (workout_id, user_id, source, external_id, streams, bests, heart) values ($1, $2, 'garmin', $6, $3::jsonb, $4::jsonb, $5::jsonb)`, [
      id, alex, JSON.stringify(STREAMS), JSON.stringify([{ distanceM: 1000, seconds }]), JSON.stringify(HEART), data.externalId,
    ]);
    return id;
  };
  const own = async (user: string, id: string) => (await t.asUser<{ a: Json | null }>(user, 'select public.get_workout_streams($1) as a', [id]))[0]?.a ?? null;
  const eventOf = async (id: string) => (await t.admin<{ id: string }>(`select id from public.activity_events where payload ->> 'workoutId' = $1`, [id]))[0]?.id ?? '';
  const seen = async (user: string, id: string) => (await t.asUser<{ a: Json | null }>(user, 'select public.get_feed_activity($1) as a', [await eventOf(id)]))[0]?.a ?? null;
  const share = (visibility: string) => t.admin('update public.profiles set visibility = $2 where id = $1', [alex, visibility]);

  before(async () => {
    t = await createTestDb();
    ({ a: diego, b: alex } = await createFriends(t, { email: 'diego@example.com', fullName: 'Diego' }, { email: 'alex@example.com', fullName: 'Alex' }));
    stranger = await t.createUser({ email: 'stranger@example.com', fullName: 'Extra' });
  });

  after(async () => {
    await t.close();
  });

  test('nobody asked yet: a full friend sees the session without the heart rate, also of an account from before', async () => {
    const id = await session('2026-05-01', 270);
    const [row] = await t.admin<{ s: boolean | null }>('select share_heart_rate as s from public.profiles where id = $1', [alex]);
    assert.equal(row?.s, null, 'not asked is not the same as no');
    const friend = await seen(diego, id);
    assert.ok(friend?.streams);
    assert.ok(!/bpm|avgHr|maxHr|decoupling|hrDrift/.test(JSON.stringify(friend)));
    assert.deepEqual((await own(alex, id))?.heart, HEART);
    // A yes covers the sessions of before. It is undone so that the tests below start clean.
    await t.asUser(alex, 'update public.profiles set share_heart_rate = true where id = $1', [alex]);
    assert.ok((await seen(diego, id))?.heart);
    const [answer] = await t.admin<{ at: Date | null }>('select share_heart_rate_at as at from public.profiles where id = $1', [alex]);
    assert.ok(answer?.at, 'when it was said is kept');
    await assert.rejects(t.asUser(alex, `update public.profiles set share_heart_rate_at = '2020-01-01' where id = $1`, [alex]), /permission denied/);
    await t.admin('delete from public.workouts where id = $1', [id]);
  });

  test('the athlete gets everything; a full friend, all but where the zones start; nobody else, nothing', async () => {
    const id = await session('2026-06-01', 250);
    assert.deepEqual(await own(alex, id), {
      streams: { ...STREAMS, bests: [{ distanceM: 1000, seconds: 250, rank: 1, of: 1 }], powerCurve: [] },
      heart: HEART,
      sameRoute: [],
    });
    assert.equal(await own(diego, id), null, 'the own function only opens own sessions');

    const friend = await seen(diego, id);
    assert.deepEqual((friend?.streams as Json).speedMps, [3, null, 3.1], 'the holes of the series stay');
    assert.deepEqual((friend?.streams as Json).speedZones, { seconds: [30, 0, 0, 0, 0] });
    assert.deepEqual(friend?.heart, { ...HEART, zones: { seconds: [0, 30, 0, 0, 0] } });
    assert.equal(await seen(stranger, id), null);

    await share('summary');
    const summary = await seen(diego, id);
    assert.deepEqual([summary?.streams, summary?.heart, summary?.completed], [undefined, undefined, { durationMin: 50 }]);
    await share('busy');
    assert.equal(await seen(diego, id), null);
    await share('full');

    for (const user of [alex, diego]) await assert.rejects(t.asUser(user, 'select * from public.workout_streams'), /permission denied/);
  });

  test('without sharing the heart rate a friend sees none of it, in the series or in the numbers', async () => {
    const id = await session('2026-06-02', 260);
    await t.asUser(alex, 'update public.profiles set share_heart_rate = false where id = $1', [alex]);
    const friend = await seen(diego, id);
    assert.equal(friend?.heart, undefined);
    assert.deepEqual(friend?.completed, { durationMin: 50, tss: 60 });
    assert.ok(friend?.streams, 'the rest stays');
    assert.ok(!/bpm|avgHr|maxHr|decoupling|hrDrift/.test(JSON.stringify(friend)));
    assert.deepEqual((await seen(alex, id))?.heart, HEART, 'the athlete still sees it');
    await t.asUser(alex, 'update public.profiles set share_heart_rate = true where id = $1', [alex]);
    assert.ok((await seen(diego, id))?.heart);
  });

  test('best efforts are ranked among the sessions up to that day', async () => {
    const id = await session('2026-07-10', 240);
    await session('2026-07-01', 230);
    await session('2026-07-20', 200);
    const bests = ((await own(alex, id))?.streams as Json).bests;
    // 1 and 2 June (250, 260) and 1 July (230) count; 20 July does not.
    assert.deepEqual(bests, [{ distanceM: 1000, seconds: 240, rank: 2, of: 4 }]);
  });

  test('power bests go by watts, with the best of the six weeks before; the longest one counts every session', async () => {
    const ride = async (date: string, watts: number, distanceM: number, ascentM: number, climbM?: number) => {
      const [w] = await t.asUser<{ id: string }>(alex, `insert into public.workouts (date, sport, title, duration_min, intensity) values ($1, 'bike', 'Bici', 60, 'endurance') returning id`, [date]);
      const id = w?.id ?? '';
      await t.asUser(alex, `update public.workouts set status = 'completed', completed = $2::jsonb where id = $1`, [id, JSON.stringify({ source: 'garmin', externalId: `b-${date}`, durationMin: 60, distanceM })]);
      await t.admin(`insert into public.workout_streams (workout_id, user_id, source, external_id, streams, bests) values ($1, $2, 'garmin', $5, $3::jsonb, $4::jsonb)`, [
        id, alex, JSON.stringify(STREAMS), JSON.stringify([{ distanceM: 5000, seconds: 600 }, { seconds: 300, watts }, { ascentM }, ...(climbM ? [{ climbM }] : [])]), `b-${date}`,
      ]);
      return id;
    };
    await ride('2026-03-01', 320, 60000, 900, 200);
    await ride('2026-05-20', 280, 40000, 400);
    const id = await ride('2026-06-10', 300, 50000, 700, 350);
    const streams = (await own(alex, id))?.streams as Json;
    assert.deepEqual(streams.powerCurve, [{ seconds: 300, watts: 300, rank: 2, of: 3, recentW: 280 }], '320 W were more than six weeks before');
    assert.deepEqual(streams.bests, [{ distanceM: 5000, seconds: 600, rank: 1, of: 3 }]);
    assert.deepEqual([streams.longest, streams.mostAscent, streams.topClimb], [{ rank: 2, of: 3 }, { rank: 2, of: 3 }, { rank: 1, of: 2 }]);
  });

  test('the other times on the same route: same way, same length; only the athlete sees them', async () => {
    const waypoints = (lat: number) => Array.from({ length: 9 }, (_, i) => [lat + i * 0.01, -0.37 + (i % 2) * 0.001]);
    const run = async (date: string, seconds: number, points: number[][], distanceM = 10000) => {
      const id = await session(date, seconds, { distanceM });
      await t.admin(`insert into public.workout_routes (workout_id, user_id, polyline, waypoints) values ($1, $2, 'x', $3::jsonb)`, [id, alex, JSON.stringify(points)]);
      return id;
    };
    const first = await run('2026-08-01', 250, waypoints(39.4));
    const id = await run('2026-08-08', 240, waypoints(39.4005));
    await run('2026-08-09', 240, waypoints(39.5));
    await run('2026-08-10', 240, waypoints(39.4), 12000);
    await run('2026-08-11', 240, [...waypoints(39.4)].reverse());
    assert.deepEqual((await own(alex, id))?.sameRoute, [
      { workoutId: id, date: '2026-08-08', seconds: 3000, distanceM: 10000 },
      { workoutId: first, date: '2026-08-01', seconds: 3000, distanceM: 10000 },
    ]);
    for (let day = 10; day < 32; day += 1) await run(`2026-10-${day}`, 240, waypoints(39.4));
    const many = (await own(alex, first))?.sameRoute as Json[];
    assert.deepEqual([many.length, many.at(-1)?.workoutId], [20, first], 'an old session is always in its own list');
    assert.equal((await seen(diego, id))?.sameRoute, undefined);
    assert.ok(!/waypoints|39\.4/.test(JSON.stringify(await seen(diego, id))));
    await assert.rejects(t.asUser(alex, `update public.workout_routes set waypoints = null where workout_id = $1`, [id]), /permission denied/);
  });

  test('a session that is no longer that activity shows no series', async () => {
    const id = await session('2026-06-03', 270);
    await t.asUser(alex, `update public.workouts set completed = '{"durationMin":50}'::jsonb where id = $1`, [id]);
    assert.equal(await own(alex, id), null);
    assert.equal((await seen(diego, id))?.heart, undefined);
    // Linked to another activity later: not the old one's charts, and the heart rate of the new one takes its place.
    await t.asUser(alex, `update public.workouts set completed = '{"source":"healthkit","externalId":"HK-9","durationMin":50}'::jsonb where id = $1`, [id]);
    assert.equal(await own(alex, id), null);
    const { zones: _zones, ...heart } = HEART;
    const [saved] = await t.asUser<{ ok: boolean }>(alex, 'select public.save_workout_heart($1, 10, $2::jsonb) as ok', [id, JSON.stringify(heart)]);
    assert.equal(saved?.ok, true);
    const now = await own(alex, id);
    assert.deepEqual([now?.heart, (now?.streams as Json).speedMps, (now?.streams as Json).bests], [heart, undefined, []]);
    await t.asUser(alex, 'delete from public.workouts where id = $1', [id]);
    assert.deepEqual(await t.admin('select 1 from public.workout_streams where workout_id = $1', [id]), []);
  });

  test('Apple Salud: only for own sessions that came from it, only valid numbers, never over a watch file', async () => {
    const watch = await session('2026-06-04', 280);
    const [w] = await t.asUser<{ id: string }>(alex, `insert into public.workouts (date, sport, title, duration_min, intensity) values ('2026-06-05', 'strength', 'Fuerza', 40, 'endurance') returning id`);
    const id = w?.id ?? '';
    const save = (user: string, workout: string, heart: unknown, step = 10) => t.asUser<{ ok: boolean }>(user, 'select public.save_workout_heart($1, $2, $3::jsonb) as ok', [workout, step, JSON.stringify(heart)]);
    await assert.rejects(save(alex, id, HEART), /no encontrado/, 'not finished');
    await t.asUser(alex, `update public.workouts set status = 'completed', completed = '{"source":"healthkit","externalId":"HK","durationMin":40}'::jsonb where id = $1`, [id]);
    await assert.rejects(save(diego, id, HEART), /no encontrado/);
    await assert.rejects(save(alex, watch, HEART), /no encontrado/);
    for (const bad of [null, {}, { ...HEART, bpm: [140] }, { ...HEART, bpm: [140, 'x'] }, { ...HEART, bpm: [140, 900] }, { ...HEART, max: '150' }, { ...HEART, bpm: Array(401).fill(140) }]) {
      await assert.rejects(save(alex, id, bad), /no válido/, JSON.stringify(bad)?.slice(0, 60));
    }
    assert.equal((await save(alex, id, { ...HEART, extra: 'x', zones: { seconds: [1, 2], bounds: [] } }))[0]?.ok, true);
    const [{ completed }] = await t.asUser<{ completed: Record<string, unknown> }>(alex, 'select completed from public.workouts where id = $1', [id]);
    assert.ok(Date.parse(String(completed.streamsAt)) > 0, 'read once');
    assert.equal(completed.durationMin, 40);
    const { zones: _zones, ...clean } = HEART;
    assert.deepEqual((await own(alex, id))?.heart, clean, 'only the known fields, and no broken zones');
    await t.admin(`update public.workout_streams set source = 'garmin' where workout_id = $1`, [id]);
    assert.equal((await save(alex, id, HEART))[0]?.ok, false, 'the file of a watch stays');
  });
});
