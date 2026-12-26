/** Alimentación (20261224000100_nutrition.sql): what the tables accept, that it can run twice and that friends see none of it. */
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

import { createFriends, createTestDb, isoDay, isoMonday, pgError, readSupabaseFile } from './harness.ts';
import type { TestDb } from './harness.ts';

const CHECK = pgError({ code: '23514' });

describe('nutrition', () => {
  let t: TestDb;
  let me: string;
  let friend: string;

  before(async () => {
    t = await createTestDb();
    ({ a: me, b: friend } = await createFriends(t, { email: 'eat@example.com', fullName: 'Eva' }, { email: 'pal@example.com', fullName: 'Pau' }));
  });

  after(async () => {
    await t.close();
  });

  test('a profile is saved again over itself, and a friend with full visibility cannot read it', async () => {
    const upsert = `insert into public.nutrition_profiles (user_id, weight_kg, diet, allergens, dislikes, servings) values ($1, $2, 'vegetarian', '{gluten,nuts}', '{cilantro}', 2)
       on conflict (user_id) do update set weight_kg = excluded.weight_kg`;
    await t.asUser(me, upsert, [me, 70.5]);
    await t.asUser(me, upsert, [me, 69.8]);
    const rows = await t.asUser<{ weight_kg: string; allergens: string[] }>(me, 'select weight_kg, allergens from public.nutrition_profiles');
    assert.deepEqual(rows.map((r) => [Number(r.weight_kg), r.allergens]), [[69.8, ['gluten', 'nuts']]]);
    assert.deepEqual(await t.asUser(friend, 'select * from public.nutrition_profiles'), []);
  });

  test('impossible values are refused', async () => {
    const set = (sql: string) => t.asUser(me, `update public.nutrition_profiles set ${sql} where user_id = $1`, [me]);
    for (const sql of ['weight_kg = 20', 'weight_kg = 400', `diet = 'keto'`, `allergens = '{gluten,polvo}'`, 'servings = 0', `dislikes = array(select 'x' from generate_series(1, 31))`]) {
      await assert.rejects(set(sql), CHECK, sql);
    }
    await set('weight_kg = null');
  });

  test('menus start on Monday and stay small', async () => {
    const insert = (week: string, meals: string) => t.asUser(me, `insert into public.meal_plans (week_start, meals) values ($1, $2::jsonb)`, [week, meals]);
    await insert(isoMonday(0), JSON.stringify([{ date: isoMonday(0), slot: 'lunch', recipeId: 'x', portion: 1 }]));
    await assert.rejects(t.asUser(me, `insert into public.meal_plans (week_start) values ($1::date + 1)`, [isoMonday(1)]), CHECK);
    await assert.rejects(insert(isoMonday(1), JSON.stringify(Array.from({ length: 29 }, () => ({})))), CHECK);
    await assert.rejects(insert(isoMonday(1), '{}'), CHECK);
    assert.deepEqual(await t.asUser(friend, 'select * from public.meal_plans'), []);
  });

  test('the same photo id cannot be saved twice, and a meal can be reviewed', async () => {
    const id = '11111111-1111-4111-8111-111111111111';
    const insert = `insert into public.nutrition_logs (id, date, meal, description, needs_review) values ($1, $2, 'lunch', 'Pasta', true)`;
    await t.asUser(me, insert, [id, isoDay(0)]);
    await assert.rejects(t.asUser(me, insert, [id, isoDay(0)]), pgError({ code: '23505' }));
    const [row] = await t.asUser<{ needs_review: boolean }>(me, `update public.nutrition_logs set needs_review = false where id = $1 returning needs_review`, [id]);
    assert.equal(row?.needs_review, false);
    assert.equal((await t.asUser(friend, `update public.nutrition_logs set needs_review = true where id = $1 returning 1`, [id])).length, 0);
    await assert.rejects(t.asUser(me, `update public.nutrition_logs set recipe_id = 'No Vale' where id = $1`, [id]), CHECK);
  });

  test('running the migration again changes nothing', async () => {
    await t.db.exec(readSupabaseFile('migrations/20261224000100_nutrition.sql'));
    assert.equal((await t.asUser(me, 'select 1 from public.nutrition_profiles')).length, 1);
  });

  test('signed-out visitors have no access', async () => {
    for (const table of ['nutrition_profiles', 'meal_plans']) {
      const [row] = await t.admin<{ ok: boolean }>(`select has_table_privilege('anon', 'public.${table}', 'select') as ok`);
      assert.equal(row?.ok, false);
    }
  });
});
