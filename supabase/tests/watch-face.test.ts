import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

import { createTestDb, pgError } from './harness.ts';
import type { TestDb } from './harness.ts';

const hash = (n: number): string => n.toString(16).padStart(64, '0');
const code = (n: number): string => n.toString().padStart(8, '0');

describe('watch faces', () => {
  let t: TestDb;
  let me: string;
  let other: string;

  const ask = async (h: string, c: string) => {
    const [row] = await t.asService<{ user_id: string | null; code: string | null }>('select user_id, code from public.svc_watch_face($1, $2)', [h, c]);
    assert.ok(row);
    return row;
  };
  const link = (user: string, c: string) => t.asUser(user, 'select public.link_watch_face($1)', [c]);

  before(async () => {
    t = await createTestDb();
    me = await t.createUser({ email: 'watch@example.com' });
    other = await t.createUser({ email: 'watch-other@example.com' });
  });
  after(async () => {
    await t.close();
  });

  test('a new watch keeps its code until someone types it, and then has an owner', async () => {
    assert.deepEqual(await ask(hash(1), code(1)), { user_id: null, code: code(1) });
    assert.deepEqual(await ask(hash(1), code(99)), { user_id: null, code: code(1) });
    await link(me, code(1));
    assert.deepEqual(await ask(hash(1), code(99)), { user_id: me, code: null });
    // The code works once.
    await assert.rejects(link(other, code(1)), pgError({ hint: 'not_found' }));
  });

  test('the client sees only its own watches, and never the hash or the code', async () => {
    const mine = await t.asUser(me, 'select id, linked_at, last_seen_at from public.watch_faces');
    assert.equal(mine.length, 1);
    assert.deepEqual(await t.asUser(other, 'select id from public.watch_faces'), []);
    for (const column of ['token_hash', 'code', '*']) {
      await assert.rejects(t.asUser(me, `select ${column} from public.watch_faces`), pgError({ code: '42501' }));
    }
    await assert.rejects(t.asAnon('select public.link_watch_face($1)', [code(1)]), pgError({ code: '42501' }));
    await assert.rejects(t.asUser(me, 'select * from public.svc_watch_face($1, $2)', [hash(7), code(7)]), pgError({ code: '42501' }));
    await assert.rejects(t.asUser(me, 'insert into public.watch_faces (token_hash, code) values ($1, $2)', [hash(8), code(8)]), pgError({ code: '42501' }));
    await assert.rejects(t.asUser(me, 'update public.watch_faces set user_id = $1', [other]), pgError({ code: '42501' }));
  });

  test('removing it unlinks the watch: it gets a new code', async () => {
    await t.asUser(other, 'delete from public.watch_faces');
    assert.equal((await ask(hash(1), code(2))).user_id, me);
    await t.asUser(me, 'delete from public.watch_faces');
    assert.deepEqual(await ask(hash(1), code(2)), { user_id: null, code: code(2) });
  });

  test('five watches at most', async () => {
    for (let i = 10; i < 16; i += 1) await ask(hash(i), code(i));
    for (let i = 10; i < 15; i += 1) await link(me, code(i));
    await assert.rejects(link(me, code(15)), pgError({ hint: 'conflict' }));
    await link(other, code(15));
  });

  test('unlinked watches are forgotten after a month and capped; linked ones stay', async () => {
    await t.admin("update public.watch_faces set last_seen_at = now() - interval '31 days'");
    // A watch the server already knows is enough: hash(10) is linked.
    await ask(hash(10), code(10));
    const [gone] = await t.admin<{ n: number }>('select count(*)::int as n from public.watch_faces where user_id is null');
    assert.equal(gone?.n, 0);
    await ask(hash(50), code(50));
    const [old] = await t.admin<{ n: number }>('select count(*)::int as n from public.watch_faces where user_id is null');
    assert.equal(old?.n, 1);
    await t.admin(
      `insert into public.watch_faces (token_hash, code, last_seen_at)
       select lpad(to_hex(g), 64, '0'), lpad(g::text, 8, '0'), now() + g * interval '1 second' from generate_series(1000, 6100) g`,
    );
    await ask(hash(51), code(51));
    const [counts] = await t.admin<{ free: number; owned: number }>(
      'select count(*) filter (where user_id is null)::int as free, count(user_id)::int as owned from public.watch_faces',
    );
    assert.deepEqual(counts, { free: 5000, owned: 6 });
  });
});
