import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

import { createTestDb, isoDay } from './harness.ts';
import type { TestDb } from './harness.ts';

/** `20261226000290`: the activity screen hides the map of a quedada like the feed does (docs/ARCHITECTURE.md §38). */
describe('the map of a quedada in get_feed_activity', () => {
  let t: TestDb;
  before(async () => {
    t = await createTestDb();
  });
  after(() => t.close());

  test('a friend gets it only while everyone who was in it shares everything; the author always', async () => {
    const [diego, alex, nico] = await Promise.all(['Diego', 'Alex', 'Nico'].map((fullName) => t.createUser({ email: `${fullName.toLowerCase()}@example.com`, fullName })));
    for (const friend of [alex, nico]) {
      await t.admin(`insert into public.friendships (requester_id, addressee_id, status, responded_at) values ($1, $2, 'accepted', now())`, [diego, friend]);
    }
    const [s] = await t.asUser<{ id: string }>(diego as string, 'select public.propose_joint_session($1::jsonb, $2::uuid[]) as id', [
      JSON.stringify({ sport: 'run', date: isoDay(0), startTime: '19:00', durationMin: 60, title: 'Mapa' }),
      [alex, nico],
    ]);
    for (const friend of [alex, nico]) await t.asUser(friend as string, 'select public.respond_joint_session($1, true)', [s?.id]);
    const [w] = await t.admin<{ id: string }>(
      `update public.workouts set status = 'completed', completed = '{"durationMin": 60}' where joint_session_id = $1 and user_id = $2 returning id`,
      [s?.id, diego],
    );
    await t.admin('insert into public.workout_routes (workout_id, user_id, polyline, shared_polyline, waypoints) values ($1, $2, $3, $4, $5::jsonb)', [w?.id, diego, 'ENTERA', 'RECORTADA', JSON.stringify(Array(9).fill([0, 0]))]);
    const [e] = await t.admin<{ id: string }>(`select id from public.activity_events where payload ->> 'workoutId' = $1`, [w?.id]);
    const route = async (user: string | undefined) =>
      (await t.asUser<{ a: { route?: string } }>(user as string, 'select public.get_feed_activity($1) as a', [e?.id]))[0]?.a.route ?? null;

    assert.equal(await route(alex), 'RECORTADA');
    // Cut the old way, around the door of the home: only the athlete gets a map.
    await t.admin(`update public.workout_routes set waypoints = null`);
    assert.deepEqual([await route(alex), await route(diego)], [null, 'ENTERA']);
    await t.admin(`update public.workout_routes set waypoints = $1::jsonb, shared_polyline = 'RECORTADA'`, [JSON.stringify(Array(9).fill([0, 0]))]);
    assert.equal(await route(alex), 'RECORTADA');
    await t.admin(`update public.profiles set visibility = 'busy' where id = $1`, [nico]);
    assert.deepEqual([await route(alex), await route(diego)], [null, 'ENTERA']);
  });
});
