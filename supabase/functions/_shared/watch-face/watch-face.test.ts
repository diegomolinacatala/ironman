import assert from 'node:assert/strict';
import test from 'node:test';
import { sha256Hex } from '../crypto.ts';
import { silentLogger } from '../log.ts';
import { createRateLimiter } from '../mcp/token-gate.ts';
import { dayNumber } from '../planning/domain/watchFace.ts';
import { emptyState, fakeStore, FRIEND, NOW, profile, USER, workout } from '../testing/fakes.ts';
import { handleWatchFaceHttp, newWatchCode, pollMinutes, unlinkedPollMinutes } from './http.ts';
import type { WatchFaceDeps, WatchLink } from './http.ts';

const SECRET = `rb_${'a1'.repeat(32)}`;
const get = (secret: string | null = SECRET, method = 'GET'): Request =>
  new Request('https://x.test/functions/v1/watch-face', { method, headers: secret ? { Authorization: `Bearer ${secret}` } : {} });

function setup(link: WatchLink | Error, over: Partial<WatchFaceDeps> = {}) {
  const state = emptyState();
  state.profiles.push(profile());
  state.workouts.push(
    workout({ date: '2026-10-23', title: 'Ayer' }),
    workout({ date: '2026-10-24', startTime: '19:00', title: 'Rodaje', notes: undefined, description: 'PRIVADO' } as never),
    workout({ date: '2026-10-24', title: 'De otra persona', userId: FRIEND }),
    workout({ date: '2026-10-30', title: 'Último día' }),
    workout({ date: '2026-10-31', title: 'Fuera' }),
  );
  const seen: string[] = [];
  const deps: WatchFaceDeps = {
    resolve: async (hash, code) => {
      seen.push(hash, code);
      if (link instanceof Error) throw link;
      return link;
    },
    reader: fakeStore(state),
    rateLimiter: createRateLimiter({ limit: 6, windowMs: 60_000, failureLimit: 2 }),
    now: () => NOW,
    logger: silentLogger,
    ...over,
  };
  return { deps, seen };
}

test('a linked watch gets the eight days of its owner and nothing it does not draw', async () => {
  const { deps, seen } = setup({ userId: USER });
  const res = await handleWatchFaceHttp(get(), deps);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('cache-control'), 'private, no-store');
  assert.equal(seen[0], await sha256Hex(SECRET));
  const text = await res.text();
  const body = JSON.parse(text);
  assert.equal(body.from, dayNumber('2026-10-23'));
  assert.equal(body.every, 30);
  assert.deepEqual(body.days.map((d: { title: string }[]) => d.map((s) => s.title)), [['Ayer'], ['Rodaje'], [], [], [], [], [], ['Último día']]);
  assert.doesNotMatch(text, /PRIVADO|otra persona|Fuera|diego/i);
});

test('an unlinked watch gets its code with 200, and never a plan', async () => {
  const { deps, seen } = setup({ code: 'K7QF3MZ8', createdAt: NOW.toISOString() });
  const res = await handleWatchFaceHttp(get(), deps);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { code: 'K7QF3MZ8', every: 5 });
  assert.match(seen[1] ?? '', /^[0-9A-HJKMNP-TV-Z]{8}$/);
});

test('bad secrets never reach the database; a failure is a 500, not an unlink', async () => {
  const { deps, seen } = setup({ userId: USER });
  for (const bad of [null, 'rb_123', 'x'.repeat(67)]) assert.equal((await handleWatchFaceHttp(get(bad), deps)).status, 401);
  assert.equal((await handleWatchFaceHttp(get(SECRET, 'POST'), deps)).status, 405);
  assert.deepEqual(seen, []);
  const broken = await handleWatchFaceHttp(get(), setup(new Error('db down')).deps);
  assert.equal(broken.status, 500);
  assert.doesNotMatch(await broken.text(), /db down/);
});

test('one phone cannot keep asking for codes', async () => {
  const { deps } = setup({ code: 'K7QF3MZ8', createdAt: NOW.toISOString() });
  const statuses: number[] = [];
  for (let i = 0; i < 3; i += 1) statuses.push((await handleWatchFaceHttp(get(`rb_${String(i).repeat(64)}`), deps)).status);
  assert.deepEqual(statuses, [200, 200, 429]);
});

test('pace: half an hour by day, asleep at night, five minutes while it is being linked', () => {
  assert.equal(pollMinutes('12:00'), 30);
  assert.equal(pollMinutes('22:59'), 30);
  assert.equal(pollMinutes('23:10'), 350);
  assert.equal(pollMinutes('02:00'), 180);
  assert.equal(pollMinutes('04:50'), 30);
  assert.equal(unlinkedPollMinutes('2026-10-24T09:30:00Z', NOW), 5);
  assert.equal(unlinkedPollMinutes('2026-10-24T08:30:00Z', NOW), 60);
  assert.notEqual(newWatchCode(), newWatchCode());
});
