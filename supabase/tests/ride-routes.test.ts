import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { createTestDb, pgError } from './harness.ts';
import type { TestDb } from './harness.ts';

describe('ride routes (20261226000700_ride_routes.sql)', () => {
  let t: TestDb;
  let ana: string;
  before(async () => {
    t = await createTestDb();
    ana = await t.createUser({ email: 'ana@example.com' });
  });
  after(async () => t.close());

  /** Forgets who has searched lately, so only what a test is about decides. */
  const rested = () => t.asService(`update public.ai_usage set created_at = created_at - interval '2 minutes'`);
  const claim = async (km = 50, o: { user?: string; own?: boolean; limit?: number } = {}): Promise<string | undefined> =>
    (await t.asService<{ turn: string }>('select public.svc_claim_route_search($1, $2, 39.99, -0.04, $3, false, $4) as turn', [o.user ?? ana, o.own ?? false, km, o.limit ?? 100]))[0]?.turn;
  const age = (sets: string) => t.asService(`update public.route_pools set ${sets} where km = 50 and owner is null`);
  const clear = async () => { await t.asService('delete from public.route_pools'); await rested(); };

  test('only the service sees the caches and may claim a search', async () => {
    for (const table of ['route_pools', 'route_controls']) {
      await assert.rejects(t.asUser(ana, `select * from public.${table}`), pgError({ code: '42501' }));
      await assert.rejects(t.asAnon(`select * from public.${table}`), pgError({ code: '42501' }));
    }
    await assert.rejects(t.asUser(ana, 'select public.svc_claim_route_search($1, false, 39.99, -0.04, 50, false, 5)', [ana]), pgError({ code: '42501' }));
    await assert.rejects(claim(5), pgError({ code: '23514' }));
  });

  test('one search per place; it can be repeated when it dies, fails or gets old', async () => {
    await clear();
    const again = async () => { await rested(); return claim(); };
    assert.equal(await claim(), 'claimed');
    assert.equal(await again(), 'taken', 'under way');
    await age(`started_at = now() - interval '4 minutes'`);
    assert.equal(await again(), 'claimed', 'the other one died');
    await age('started_at = null, failed_at = now()');
    assert.equal(await again(), 'taken', 'it has just failed');
    await age(`failed_at = now() - interval '2 minutes'`);
    assert.equal(await again(), 'claimed');
    await age(`tracks = '[{}]', started_at = null, renew_at = current_date + 1`);
    assert.equal(await again(), 'taken', 'recent');
    await age(`renew_at = current_date`);
    assert.equal(await again(), 'claimed', 'old roads are looked at again');
  });

  test('one per athlete and minute, two in all, and a daily limit that writes nothing', async () => {
    await clear();
    const [bob, eva] = [await t.createUser({ email: 'bob@example.com' }), await t.createUser({ email: 'eva@example.com' })];
    assert.equal(await claim(50), 'claimed');
    assert.equal(await claim(60), 'busy', 'the same athlete at once');
    assert.equal(await claim(60, { user: bob }), 'claimed');
    assert.equal(await claim(70, { user: eva }), 'busy', 'two under way');
    await clear();
    assert.equal(await claim(50, { user: eva, limit: 0 }), 'limited');
    assert.deepEqual(await t.asService('select 1 from public.route_pools'), []);
  });

  test('around a usual start the rides are only of who asked, and go with the account', async () => {
    await clear();
    const kai = await t.createUser({ email: 'kai@example.com' });
    assert.equal(await claim(50, { user: kai, own: true }), 'claimed');
    assert.equal(await claim(50), 'claimed', 'someone else starts from zero: nothing tells the place was asked for');
    await t.asService('delete from public.profiles where id = $1', [kai]);
    assert.deepEqual(await t.asService('select owner from public.route_pools'), [{ owner: null }]);
  });

  test('forgets what nobody renews and keeps the newest', async () => {
    await clear();
    await t.asService(`insert into public.route_pools (lat, lon, km, hilly, tracks, renew_at, failed_at) values
      (1, 1, 50, false, '[]', current_date - 31, null), (2, 1, 50, false, null, null, now() - interval '2 days'), (3, 1, 50, false, '[]', current_date - 29, null)`);
    await t.asService(`insert into public.route_controls (cell, nodes, fetched_on) values ('1.00,1.00', '[]', current_date - 91), ('2.00,1.00', '[]', current_date - 89)`);
    await t.asService(`insert into public.route_pools (lat, lon, km, hilly, tracks, renew_at) select 4, n / 100.0, 50, false, '[]', current_date + 60 from generate_series(1, 799) n`);
    await claim(20);
    assert.deepEqual(await t.asService('select count(*)::int as n, min(lat)::float as lat from public.route_pools'), [{ n: 800, lat: 4 }]);
    assert.deepEqual(await t.asService('select cell from public.route_controls'), [{ cell: '2.00,1.00' }]);
  });

  test('a set renewed after months is not forgotten while it is searched for', async () => {
    await clear();
    assert.equal(await claim(50), 'claimed');
    await t.asService(`update public.route_pools set tracks = '[]', renew_at = current_date - 31, started_at = null`);
    await t.asService(`delete from public.ai_usage`);
    assert.equal(await claim(50), 'claimed');
    assert.equal((await t.asService('select 1 from public.route_pools')).length, 1);
  });

  test('the routing engine has its own turn; squares are kept by name', async () => {
    const reserve = async () => (await t.asService<{ ok: boolean }>(`select public.svc_reserve_provider_call('valhalla', 60000) as ok`))[0]?.ok;
    assert.deepEqual([await reserve(), await reserve()], [true, false]);
    await t.asService(`insert into public.route_controls (cell, nodes) values ('39.75,-0.25', '[]')`);
    await assert.rejects(t.asService(`insert into public.route_controls (cell, nodes) values ('castellon', '[]')`), pgError({ code: '23514' }));
  });
});
