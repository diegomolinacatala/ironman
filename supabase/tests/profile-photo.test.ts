/** Profile photo (20261223000100_profile_photo.sql): a small JPEG data URL fits, anything larger or different does not. */
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { createTestDb, pgError } from './harness.ts';
import type { TestDb } from './harness.ts';

describe('profiles.avatar_url', () => {
  let t: TestDb;
  let user: string;
  const set = (value: string | null) => t.asUser(user, 'update public.profiles set avatar_url = $2 where id = $1 returning 1', [user, value]);

  before(async () => {
    t = await createTestDb();
    user = await t.createUser({ email: 'photo@example.com' });
  });
  after(async () => {
    await t.close();
  });

  test('a small JPEG is saved and removed; a big one, another type or a long address is refused', async () => {
    const photo = `data:image/jpeg;base64,${'A'.repeat(8_000)}==`;
    await set(photo);
    assert.equal((await t.admin<{ avatar_url: string }>('select avatar_url from public.profiles where id = $1', [user]))[0]?.avatar_url, photo);
    for (const bad of [`data:image/jpeg;base64,${'A'.repeat(20_000)}`, `data:image/svg+xml;base64,${'A'.repeat(600)}`, `https://example.com/${'a'.repeat(600)}`]) {
      await assert.rejects(set(bad), pgError({ code: '23514' }));
    }
    await set(null);
  });
});
