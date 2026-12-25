/**
 * Workouts on the watch (20261226000300_watch_workouts.sql): which changes ask for a delivery, the
 * claim (one run at a time, takeover, retries), the new local day, and who can read the tables.
 */
import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, test } from 'node:test';

import { createTestDb, isoDay, pgError, readSupabaseFile } from './harness.ts';
import type { TestDb } from './harness.ts';

interface Delivery {
  requested: boolean;
  attempts: number;
  retry: boolean;
  claimed: boolean;
  today: boolean;
}

describe('watch deliveries', () => {
  let t: TestDb;
  let ana: string;
  let bea: string;

  const connect = (user: string, provider = 'coros_mcp') =>
    t.admin(`insert into public.integration_credentials (user_id, provider, secret_ciphertext) values ($1, $2, 'cipher')`, [user, provider]);

  const delivery = async (user: string, provider = 'coros_mcp'): Promise<Delivery | undefined> => {
    const [row] = await t.admin<Delivery>(
      `select requested_at is not null as requested, attempts, retry_at is not null as retry,
              coalesce(claimed_until > now(), false) as claimed,
              checked_on = (now() at time zone 'Europe/Madrid')::date as today
       from public.watch_deliveries where user_id = $1 and provider = $2`,
      [user, provider],
    );
    return row;
  };

  const claim = (user: string | null = null, provider: string | null = null) =>
    t.asService<{ user_id: string; provider: string; attempts: number }>('select * from public.svc_claim_watch_delivery($1, $2)', [user, provider]);

  /** As after a run that found nothing left to send. */
  const settle = () =>
    t.admin(`update public.watch_deliveries set requested_at = null, retry_at = null, claimed_until = null, attempts = 0`);

  const addWorkout = async (user: string, date: string): Promise<string> => {
    const [row] = await t.asUser<{ id: string }>(
      user,
      `insert into public.workouts (user_id, date, sport, title, duration_min, intensity) values ($1, $2, 'run', 'Rodaje', 40, 'endurance') returning id`,
      [user, date],
    );
    return row?.id ?? '';
  };

  before(async () => {
    t = await createTestDb();
    ana = await t.createUser({ email: 'watch-a@example.com' });
    bea = await t.createUser({ email: 'watch-b@example.com' });
  });

  beforeEach(async () => {
    await t.admin('delete from public.integration_credentials');
    await t.admin('delete from public.watch_deliveries');
    await t.admin('delete from public.workouts');
    await connect(ana);
    await settle();
  });

  after(async () => {
    await t.close();
  });

  test('connecting a watch asks for a delivery; the Garmin personal key cannot receive any', async () => {
    await connect(bea);
    assert.equal((await delivery(bea))?.requested, true);
    await t.admin('delete from public.integration_credentials where user_id = $1', [bea]);
    await settle();
    await connect(bea, 'garmin_personal');
    assert.equal(await delivery(bea, 'garmin_personal'), undefined);
    await addWorkout(bea, isoDay());
    assert.equal((await delivery(bea))?.requested, false);
    assert.deepEqual(await claim(bea, 'coros_mcp'), []);
  });

  test('disconnecting and connecting again keeps the switch and what the account holds, to be found by name', async () => {
    const add = (provider: string) =>
      t.admin(
        `insert into public.watch_workouts (user_id, provider, date, workout_id, sport, name, remote_id, fingerprint)
         values ($1, $2, $3, gen_random_uuid(), 'run', 'Rodaje', '7', 'hash')`,
        [ana, provider, isoDay()],
      );
    await connect(ana, 'garmin_training');
    await add('coros_mcp');
    await add('garmin_training');
    await t.admin('update public.watch_deliveries set enabled = false');
    await t.admin('delete from public.integration_credentials');
    await connect(ana);
    await connect(ana, 'garmin_training');
    const rows = await t.admin('select provider, name, remote_id, fingerprint from public.watch_workouts order by provider');
    assert.deepEqual(rows, [
      { provider: 'coros_mcp', name: 'Rodaje', remote_id: null, fingerprint: null },
      { provider: 'garmin_training', name: 'Rodaje', remote_id: '7', fingerprint: null },
    ]);
    const [off] = await t.admin<{ n: number }>('select count(*)::int as n from public.watch_deliveries where not enabled');
    assert.equal(off?.n, 2);
  });

  test('today and tomorrow count, whatever changes them; other days, a nota and other athletes do not', async () => {
    await addWorkout(ana, isoDay(9));
    await addWorkout(bea, isoDay());
    assert.equal((await delivery(ana))?.requested, false);

    const id = await addWorkout(ana, isoDay(1));
    assert.equal((await delivery(ana))?.requested, true);
    const changes = [
      `update public.workouts set steps = '[{"kind":"work","durationMin":30}]' where id = $1`,
      `update public.workouts set duration_min = 55 where id = $1`,
      `update public.workouts set status = 'skipped' where id = $1`,
      `update public.workouts set date = date + 12 where id = $1`,
      `update public.workouts set date = date - 12 where id = $1`,
      `delete from public.workouts where id = $1`,
    ];
    await settle();
    await t.asUser(ana, `update public.workouts set is_key = true, start_time = '07:00' where id = $1`, [id]);
    assert.equal((await delivery(ana))?.requested, false);
    for (const sql of changes) {
      await settle();
      await t.asUser(ana, sql, [id]);
      assert.equal((await delivery(ana))?.requested, true, sql);
    }
  });

  test('thresholds, time zone and races ask for it; the rest of the profile does not', async () => {
    await t.asUser(ana, `update public.profiles set display_name = 'Ana' where id = $1`, [ana]);
    assert.equal((await delivery(ana))?.requested, false);
    await t.asUser(ana, `update public.profiles set thresholds = '{"lthr":171}' where id = $1`, [ana]);
    assert.equal((await delivery(ana))?.requested, true);
    await settle();
    await t.asUser(ana, `update public.profiles set timezone = 'Europe/Lisbon' where id = $1`, [ana]);
    assert.equal((await delivery(ana))?.requested, true);
    await t.asUser(ana, `update public.profiles set timezone = 'Europe/Madrid' where id = $1`, [ana]);
    await settle();
    await t.asUser(ana, `insert into public.races (user_id, name, date, distance) values ($1, 'Media', $2, 'run_half')`, [ana, isoDay(40)]);
    assert.equal((await delivery(ana))?.requested, true);
  });

  test('one run at a time; what changes meanwhile stays asked for', async () => {
    await addWorkout(ana, isoDay());
    const [first] = await claim();
    assert.deepEqual([first?.user_id, first?.provider, first?.attempts], [ana, 'coros_mcp', 1]);
    assert.deepEqual(await delivery(ana), { requested: false, attempts: 1, retry: true, claimed: true, today: true });
    assert.deepEqual(await claim(), []);
    assert.deepEqual(await claim(ana, 'coros_mcp'), [], 'nor by hand');
    await addWorkout(ana, isoDay(1));
    assert.equal((await delivery(ana))?.requested, true);
    assert.deepEqual(await claim(), []);
    await t.admin('update public.watch_deliveries set claimed_until = null');
    assert.equal((await claim()).length, 1);
  });

  test('a run that never finishes is taken over, five times at most; by hand it always starts again', async () => {
    await t.admin('update public.watch_deliveries set requested_at = now()');
    for (let attempt = 1; attempt <= 5; attempt += 1) {
      assert.equal((await claim())[0]?.attempts, attempt);
      await t.admin(`update public.watch_deliveries set claimed_until = now() - interval '1 second', retry_at = retry_at - interval '1 hour'`);
    }
    assert.deepEqual(await claim(), []);
    assert.equal((await claim(ana, 'coros_mcp'))[0]?.attempts, 1);
  });

  test('switched off or with an expired connection, nothing is claimed', async () => {
    await t.admin('update public.watch_deliveries set enabled = false, requested_at = now()');
    assert.deepEqual(await claim(), []);
    assert.deepEqual(await claim(ana, 'coros_mcp'), []);
    await t.admin(`update public.watch_deliveries set enabled = true`);
    await t.admin(`update public.integration_credentials set state = 'expired'`);
    assert.deepEqual(await claim(), []);
  });

  test('connecting again takes nothing as sent: it may be another account', async () => {
    await t.admin(
      `insert into public.watch_workouts (user_id, provider, date, workout_id, sport, name, remote_id, fingerprint)
       values ($1, 'coros_mcp', $2, gen_random_uuid(), 'run', 'Rodaje', '7', 'hash')`,
      [ana, isoDay()],
    );
    const known = async () => (await t.admin<{ n: number }>('select count(fingerprint)::int as n from public.watch_workouts'))[0]?.n;
    await t.admin(`update public.integration_credentials set state = 'error'`);
    await t.admin(`update public.integration_credentials set state = 'connected'`);
    assert.equal(await known(), 1, 'a passing sync error changes nothing');
    assert.equal((await delivery(ana))?.requested, false);
    await t.admin(`update public.integration_credentials set state = 'expired'`);
    await t.admin(`update public.integration_credentials set state = 'connected'`);
    assert.equal(await known(), 0);
    assert.equal((await delivery(ana))?.requested, true);
  });

  test('a new local day asks for the next tomorrow, once', async () => {
    await t.admin('select private.request_watch_new_day()');
    assert.equal((await delivery(ana))?.requested, true);
    await claim();
    await settle();
    await t.admin('select private.request_watch_new_day()');
    assert.equal((await delivery(ana))?.requested, false);
    await t.admin('update public.watch_deliveries set checked_on = checked_on - 1, attempts = 5');
    await t.admin('select private.request_watch_new_day()');
    assert.deepEqual([(await delivery(ana))?.requested, (await delivery(ana))?.attempts], [true, 0]);
  });

  test('one entry per session and part; an emptied one is free of that rule', async () => {
    const add = (workout: string | null) =>
      t.asService(`insert into public.watch_workouts (user_id, provider, date, workout_id, sport, name) values ($1, 'coros_mcp', $2, $3, 'run', 'x')`, [
        ana,
        isoDay(),
        workout,
      ]);
    const session = '99999999-9999-4999-8999-999999999999';
    await add(session);
    await assert.rejects(add(session), pgError({ code: '23505' }));
    await add(null);
    await add(null);
  });

  test('the app reads neither table nor claims; integration_status keeps to what the released app knows', async () => {
    for (const table of ['watch_deliveries', 'watch_workouts']) {
      await assert.rejects(t.asUser(ana, `select * from public.${table}`), pgError({ code: '42501' }));
    }
    await assert.rejects(t.asUser(ana, 'select * from public.svc_claim_watch_delivery()'), pgError({ code: '42501' }));
    await connect(ana, 'garmin_training');
    const status = await t.asUser<{ provider: string }>(ana, 'select provider from public.integration_status()');
    assert.deepEqual(status.map((s) => s.provider), ['coros_mcp']);
  });

  test('deleting the account works with a watch connected and leaves nothing behind', async () => {
    await connect(bea);
    await addWorkout(bea, isoDay());
    await t.asUser(bea, 'select public.delete_my_account()');
    const [left] = await t.admin<{ n: number }>('select count(*)::int as n from public.watch_deliveries where user_id = $1', [bea]);
    assert.equal(left?.n, 0);
  });

  test('whoever had COROS connected before the migration is told, once', async () => {
    await t.admin(`insert into public.integration_credentials (user_id, provider, secret_ciphertext) values ($1, 'garmin_personal', 'cipher')`, [ana]);
    const sql = readSupabaseFile('migrations/20261226000300_watch_workouts.sql');
    await t.admin(sql.slice(sql.lastIndexOf('insert into public.notifications')));
    const told = await t.admin('select user_id, type, data from public.notifications');
    assert.deepEqual(told, [{ user_id: ana, type: 'plan_updated', data: { url: '/settings/integrations' } }]);
  });

  // Last: from here on the triggers of the platform migration are in place.
  test('platform: a change calls the function once; the tick only for what is due and connected', async () => {
    await t.admin('create table public.test_calls (body jsonb)');
    await t.admin(`create or replace function private.invoke_edge_function(p_function text, p_body jsonb default '{}'::jsonb) returns bigint language sql
      as $$ insert into public.test_calls values (p_body) returning 1::bigint $$`);
    await t.db.exec(readSupabaseFile('migrations/20261226000310_watch_workouts_platform.sql'));
    const calls = async () => (await t.admin<{ n: number }>('with gone as (delete from public.test_calls returning 1) select count(*)::int as n from gone'))[0]?.n;
    await addWorkout(ana, isoDay());
    await addWorkout(ana, isoDay(1));
    assert.equal(await calls(), 1);
    await claim();
    await settle();
    await t.admin('select private.watch_delivery_tick()');
    assert.equal(await calls(), 0, 'nothing due');
    await t.admin(`update public.watch_deliveries set retry_at = now() - interval '1 minute'`);
    await t.admin('select private.watch_delivery_tick()');
    assert.equal(await calls(), 1);
    await t.admin('delete from public.integration_credentials');
    await t.admin('select private.watch_delivery_tick()');
    assert.equal(await calls(), 0, 'disconnected');
  });
});
