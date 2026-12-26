import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

import { createFriends, createTestDb, readSupabaseFile } from './harness.ts';
import type { TestDb } from './harness.ts';

let t: TestDb;
before(async () => {
  t = await createTestDb();
});
after(() => t.close());

test('scripts/retention.sql: per week since sign-up, who did something by hand; what the watch sends does not count', async () => {
  const { a, b } = await createFriends(t, { email: 'a@example.com' }, { email: 'b@example.com' });
  await t.admin(`update public.profiles set onboarded_at = now() - interval '15 days' where id in ($1, $2)`, [a, b]);
  const done = (user: string, daysAgo: number, source: string) =>
    t.admin(
      `insert into public.workouts (user_id, date, sport, title, duration_min, intensity, status, completed)
       values ($1, current_date, 'run', 'Rodaje', 40, 'endurance', 'completed',
         jsonb_build_object('source', $3::text, 'completedAt', to_char(now() - $2::int * interval '1 day', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')))`,
      [user, daysAgo, source],
    );
  await done(a, 12, 'manual');
  await done(a, 3, 'manual');
  await done(b, 12, 'manual');
  await done(b, 3, 'garmin');

  assert.deepEqual(await t.admin(readSupabaseFile('../scripts/retention.sql')), [
    { week: 1, athletes: 2, active: 2, percent: 100 },
    { week: 2, athletes: 2, active: 1, percent: 50 },
    { week: 4, athletes: 0, active: 0, percent: null },
    { week: 8, athletes: 0, active: 0, percent: null },
  ]);
});
