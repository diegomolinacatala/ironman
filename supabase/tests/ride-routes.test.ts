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

  const claim = async (km = 50): Promise<boolean> =>
    (await t.asService<{ ok: boolean }>('select public.svc_claim_route_pool(39.99, -0.04, $1, false) as ok', [km]))[0]?.ok === true;
  const age = (sets: string) => t.asService(`update public.route_pools set ${sets} where km = 50`);

  test('only the service sees the caches and may claim a search', async () => {
    for (const table of ['route_pools', 'route_controls']) {
      await assert.rejects(t.asUser(ana, `select * from public.${table}`), pgError({ code: '42501' }));
      await assert.rejects(t.asAnon(`select * from public.${table}`), pgError({ code: '42501' }));
    }
    await assert.rejects(t.asUser(ana, 'select public.svc_claim_route_pool(39.99, -0.04, 50, false)'), pgError({ code: '42501' }));
    await assert.rejects(claim(5), pgError({ code: '23514' }));
  });

  test('one search at a time; it can be repeated when it dies, fails or gets old', async () => {
    assert.equal(await claim(), true);
    assert.equal(await claim(), false, 'under way');
    await age(`started_at = now() - interval '4 minutes'`);
    assert.equal(await claim(), true, 'the other one died');
    await age('failed_at = now()');
    assert.equal(await claim(), false, 'it has just failed');
    await age(`failed_at = now() - interval '2 minutes'`);
    assert.equal(await claim(), true);
    await age(`tracks = '[{}]', built_at = now(), failed_at = null`);
    assert.equal(await claim(), false, 'ready');
    await age(`started_at = now() - interval '61 days', built_at = now() - interval '61 days'`);
    assert.equal(await claim(), true, 'old roads are checked again');
    await age(`tracks = '[]', started_at = now() - interval '2 days', built_at = now() - interval '2 days'`);
    assert.equal(await claim(), true, 'nothing found: again the next day');
  });

  test('a start nobody uses is forgotten after 90 days', async () => {
    await age(`started_at = now() - interval '91 days'`);
    await claim(20);
    assert.deepEqual(await t.asService('select km from public.route_pools'), [{ km: 20 }]);
  });

  test('the routing engine has its own turn; squares are kept by name', async () => {
    const reserve = async () => (await t.asService<{ ok: boolean }>(`select public.svc_reserve_provider_call('valhalla', 60000) as ok`))[0]?.ok;
    assert.deepEqual([await reserve(), await reserve()], [true, false]);
    await t.asService(`insert into public.route_controls (cell, nodes) values ('39.75,-0.25', '[]')`);
    await assert.rejects(t.asService(`insert into public.route_controls (cell, nodes) values ('castellon', '[]')`), pgError({ code: '23514' }));
  });
});
