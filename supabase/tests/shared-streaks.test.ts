/** «Racha con un amigo» (20261228000100_shared_streaks.sql): consent, weeks, the pause and who can see what. */
import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, test } from 'node:test';

import { createFriends, createTestDb, isoDay, isoMonday, pgError, readSupabaseFile } from './harness.ts';
import type { TestDb } from './harness.ts';

interface Streak {
  id: string;
  friendId: string;
  friendName: string;
  status: string;
  weeks: number;
  mine: string;
  theirs: string;
}

describe('shared streaks', () => {
  let t: TestDb;
  let ana: string;
  let bea: string;
  let other: string;

  before(async () => {
    t = await createTestDb();
    ({ a: ana, b: bea } = await createFriends(t, { email: 'ana@example.com', fullName: 'Ana' }, { email: 'bea@example.com', fullName: 'Bea' }));
    other = await t.createUser({ email: 'other@example.com', fullName: 'Otro' });
    await t.admin(`update public.profiles set timezone = 'UTC'`);
  });
  after(() => t.close());
  beforeEach(async () => {
    await t.admin('delete from public.shared_streaks');
    await t.admin('delete from public.workouts');
    await t.admin('delete from public.life_events');
    await t.admin('delete from public.notifications');
  });

  const list = async (user: string) => (await t.asUser<{ s: Streak[] }>(user, 'select public.list_shared_streaks() as s'))[0]!.s;
  const propose = (user: string, friend: string) => t.asUser(user, 'select public.propose_shared_streak($1)', [friend]);
  const respond = (user: string, id: string, yes: boolean) => t.asUser(user, 'select public.respond_shared_streak($1, $2)', [id, yes]);
  const notes = (user: string) => t.admin<{ type: string; title: string; body: string }>('select type, title, body from public.notifications where user_id = $1 order by created_at', [user]);
  /** `done` of `due` sessions in the week `offset` weeks from now. */
  const week = (user: string, offset: number, done: number, due = 5) =>
    t.admin(
      `insert into public.workouts (user_id, date, sport, title, duration_min, intensity, status, completed)
       select $1, $2::date + (g % 7), 'run', 'Rodaje', 40, 'endurance', case when g < $3 then 'completed' else 'planned' end,
         case when g < $3 then '{"source":"manual"}'::jsonb end
       from generate_series(0, $4::int - 1) g`,
      [user, isoMonday(offset), done, due],
    );
  const both = async (offset: number, a: number, b: number) => {
    await week(ana, offset, a);
    await week(bea, offset, b);
  };
  /** An accepted streak that started `weeks` weeks ago. */
  const start = async (weeks: number) => {
    await propose(ana, bea);
    await respond(bea, (await list(bea))[0]!.id, true);
    await t.admin('update public.shared_streaks set started_on = $1', [isoMonday(-weeks)]);
    await t.admin('delete from public.notifications');
  };
  const sick = (user: string, kind: string, from: string, to: string) =>
    t.admin(`insert into public.life_events (user_id, kind, title, start_date, end_date) values ($1, $2, 'x', $3, $4)`, [user, kind, from, to]);

  test('nothing starts until the other accepts; only friends, and one notice a day', async () => {
    await assert.rejects(propose(ana, other), pgError({ message: /amigos/ }));
    await propose(ana, bea);
    assert.deepEqual((await list(ana)).map((s) => [s.status, s.friendName, s.weeks]), [['asked', 'Bea', 0]]);
    const [invite] = await list(bea);
    assert.equal(invite?.status, 'invited');
    await assert.rejects(respond(ana, invite!.id, true), pgError({ message: /ya no existe/ }));
    await t.asUser(ana, 'select public.end_shared_streak($1)', [invite!.id]);
    assert.deepEqual(await list(bea), []);
    await propose(ana, bea);
    assert.deepEqual((await notes(bea)).map((n) => n.type), ['streak_invite']);
    await respond(bea, (await list(bea))[0]!.id, true);
    assert.equal((await list(ana))[0]?.status, 'active');
    assert.deepEqual((await notes(ana)).map((n) => n.type), ['streak_accepted']);
  });

  test('asking somebody who had already asked starts it', async () => {
    await propose(ana, bea);
    await propose(bea, ana);
    assert.equal((await list(ana))[0]?.status, 'active');
  });

  test('one more week only when both fulfil their plan; one who fails ends it for both', async () => {
    await start(3);
    await both(-3, 5, 4);
    await both(-2, 4, 5);
    await both(-1, 5, 5);
    await both(0, 4, 1);
    assert.deepEqual((await list(ana)).map((s) => [s.weeks, s.mine, s.theirs]), [[3, 'done', 'open']]);
    await t.admin(`update public.workouts set status = 'completed', completed = '{"source":"manual"}' where user_id = $1`, [bea]);
    assert.equal((await list(bea))[0]?.weeks, 4);
    await t.admin(`update public.workouts set status = 'skipped', completed = null where user_id = $1 and date < $2`, [bea, isoMonday(-1)]);
    assert.equal((await list(ana))[0]?.weeks, 2);
  });

  test('injured or ill, the week freezes and the other is told once, without the reason', async () => {
    await start(2);
    await both(-2, 5, 5);
    await both(-1, 5, 1);
    await sick(bea, 'illness', isoMonday(-1), isoMonday(-1));
    await both(0, 1, 1);
    assert.deepEqual(await notes(ana), []);
    await sick(bea, 'injury', isoDay(0), isoDay(9));
    assert.deepEqual((await list(ana)).map((s) => [s.weeks, s.theirs]), [[1, 'paused']]);
    await t.admin(`update public.life_events set end_date = end_date + 1`);
    const told = await notes(ana);
    assert.deepEqual(told.map((n) => n.type), ['streak_paused']);
    assert.equal(told[0]?.title, 'Tu racha con Bea está en pausa');
    assert.doesNotMatch(`${told[0]?.title} ${told[0]?.body}`, /lesi|enferm|baja/i);
    assert.deepEqual(await notes(bea), []);
    await sick(ana, 'padel', isoDay(0), isoDay(0));
    assert.deepEqual(await notes(bea), []);
  });

  test('two weeks without a plan freeze it, the third ends it', async () => {
    await start(4);
    await both(-4, 5, 5);
    await both(-1, 5, 5);
    assert.equal((await list(ana))[0]?.weeks, 2);
    await t.admin('update public.shared_streaks set started_on = $1', [isoMonday(-5)]);
    await both(-5, 5, 5);
    await t.admin('delete from public.workouts where date >= $1 and date < $2', [isoMonday(-4), isoMonday(-1)]);
    assert.equal((await list(ana))[0]?.weeks, 1);
  });

  test('without the friendship there is no streak, and nobody touches the table or the helpers', async () => {
    await start(0);
    await assert.rejects(t.asUser(ana, 'select * from public.shared_streaks'), pgError({ code: '42501' }));
    await assert.rejects(t.asUser(ana, `select private.week_state($1, current_date)`, [bea]), pgError({ code: '42501' }));
    await t.asUser(other, 'select public.end_shared_streak($1)', [(await list(ana))[0]!.id]);
    assert.equal((await list(ana)).length, 1);
    await t.asUser(ana, 'select public.block_user($1)', [bea]);
    assert.deepEqual(await t.admin('select 1 from public.shared_streaks'), []);
  });

  test('the migration can run twice', async () => {
    await t.db.exec(readSupabaseFile('migrations/20261228000100_shared_streaks.sql'));
  });
});
