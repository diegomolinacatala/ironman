import assert from 'node:assert/strict';
import test from 'node:test';
import { silentLogger } from '../log.ts';
import { createGarminApi, GARMIN_TOKEN_PATH, GarminApiError, isTransientStatus } from './api.ts';
import type { GarminCredential, SyncOptions, SyncOutcome } from './credentials.ts';
import { isLinkedState, isStaleCredential, refreshGarmin } from './refresh.ts';
import type { GarminRefresher } from './refresh.ts';

const NOW = new Date('2026-12-02T18:04:00.000Z');
const now = (): Date => NOW;
const HOUR = 60 * 60_000;

function credential(overrides: Partial<GarminCredential> = {}): GarminCredential {
  return { userId: 'u1', ciphertext: 'x', keyExpiresAt: null, state: 'connected', lastSyncAt: '2026-12-02T08:27:06.000Z', lastError: null, ...overrides };
}

function okOutcome(lastSyncAt: string): SyncOutcome {
  return {
    ok: true,
    result: { metricsDays: 1, activitiesImported: 0, workoutsCompleted: 1, message: 'ok' },
    status: { provider: 'garmin_personal', state: 'connected', expiresAt: null, lastSyncAt, lastError: null },
  };
}

function refresher(c: GarminCredential | null, sync?: (c: GarminCredential, o?: SyncOptions) => Promise<SyncOutcome>) {
  const calls: { credential: GarminCredential; options?: SyncOptions }[] = [];
  let lookups = 0;
  const port: GarminRefresher = {
    getCredential: async () => {
      lookups += 1;
      return c;
    },
    sync: async (credential, options) => {
      calls.push({ credential, options });
      return (sync ?? (async () => okOutcome(NOW.toISOString())))(credential, options);
    },
  };
  return { port, calls, lookups: () => lookups };
}

const input = { staleMs: 30 * 60_000, timeoutMs: 1_000, now, logger: silentLogger };

test('a failed sync (error) is still linked; only expired needs a new key', () => {
  assert.equal(isLinkedState('connected'), true);
  assert.equal(isLinkedState('error'), true);
  assert.equal(isLinkedState('expired'), false);
  assert.equal(isLinkedState('disconnected'), false);
  assert.equal(isLinkedState(null), false);
});

test('isStaleCredential: linked and older than the threshold, never synced or unreadable', () => {
  assert.equal(isStaleCredential(credential(), NOW, HOUR), true, '09:27 → 19:04');
  assert.equal(isStaleCredential(credential({ state: 'error' }), NOW, HOUR), true, 'the 2026-12-02 case: error after a 504');
  assert.equal(isStaleCredential(credential({ lastSyncAt: '2026-12-02T18:00:00.000Z' }), NOW, HOUR), false);
  assert.equal(isStaleCredential(credential({ lastSyncAt: null }), NOW, HOUR), true);
  assert.equal(isStaleCredential(credential({ lastSyncAt: 'nope' }), NOW, HOUR), true);
  assert.equal(isStaleCredential(credential({ state: 'expired' }), NOW, HOUR), false);
  assert.equal(isStaleCredential(null, NOW, HOUR), false);
});

test('refreshGarmin syncs a stale credential with the options and returns it updated', async () => {
  const r = refresher(credential({ state: 'error', lastError: 'Garmin no responde (HTTP 504).' }));
  const outcome = await refreshGarmin(r.port, 'u1', { ...input, options: { analyze: false } });
  assert.equal(outcome.result, 'synced');
  assert.deepEqual(r.calls[0].options, { analyze: false });
  assert.equal(outcome.credential?.state, 'connected');
  assert.equal(outcome.credential?.lastSyncAt, NOW.toISOString());
  assert.equal(outcome.credential?.lastError, null);
});

test('refreshGarmin skips a fresh credential and uses the one the caller already read', async () => {
  const fresh = refresher(credential({ lastSyncAt: '2026-12-02T18:00:00.000Z' }));
  assert.equal((await refreshGarmin(fresh.port, 'u1', input)).result, 'skipped');
  assert.equal(fresh.calls.length, 0);
  const given = refresher(null);
  const outcome = await refreshGarmin(given.port, 'u1', { ...input, credential: credential() });
  assert.equal(outcome.result, 'synced');
  assert.equal(given.lookups(), 0, 'no second lookup');
});

test('refreshGarmin never throws: a failed, broken or hanging sync is "failed" and keeps the stored state', async () => {
  const failed = refresher(credential(), async (c) => ({
    ok: false,
    code: 'failed',
    message: 'x',
    status: { provider: 'garmin_personal', state: 'error', expiresAt: null, lastSyncAt: c.lastSyncAt, lastError: 'x' },
  }));
  const a = await refreshGarmin(failed.port, 'u1', input);
  assert.equal(a.result, 'failed');
  assert.equal(a.credential?.state, 'error');
  const broken = refresher(credential(), async () => Promise.reject(new Error('db down')));
  assert.equal((await refreshGarmin(broken.port, 'u1', input)).result, 'failed');
  const hanging = refresher(credential(), () => new Promise<SyncOutcome>(() => undefined));
  const b = await refreshGarmin(hanging.port, 'u1', { ...input, timeoutMs: 20 });
  assert.equal(b.result, 'failed');
  assert.equal(b.credential?.lastSyncAt, '2026-12-02T08:27:06.000Z');
  const stopped = new AbortController();
  stopped.abort();
  assert.equal((await refreshGarmin(refresher(credential()).port, 'u1', { ...input, signal: stopped.signal })).result, 'failed', 'the job deadline wins');
});

test('the API retries a transient 5xx or a missing answer once; a refused key is not retried', async () => {
  assert.equal(isTransientStatus(504), true);
  assert.equal(isTransientStatus(429), false);
  const seen: string[] = [];
  let tokenCalls = 0;
  const flaky = createGarminApi(
    async (url) => {
      seen.push(url);
      if (url.endsWith(GARMIN_TOKEN_PATH)) {
        tokenCalls += 1;
        return tokenCalls === 1 ? new Response('busy', { status: 504 }) : new Response('a.eyJleHAiOjE4OTM0NTYwMDB9.c');
      }
      return new Response('{}');
    },
    'https://garmin.test',
    { retryDelayMs: 0 },
  );
  const token = await flaky.exchangeKey('key-key-key-key-key');
  assert.equal(token.expiresAt, 1893456000);
  assert.equal(tokenCalls, 2, 'the 504 of 2026-12-02 is retried');

  const down = createGarminApi(async () => new Response('busy', { status: 504 }), 'https://garmin.test', { retryDelayMs: 0 });
  await assert.rejects(down.exchangeKey('key-key-key-key-key'), (e: unknown) => e instanceof GarminApiError && e.status === 504 && /no responde/.test(e.message));

  let offlineCalls = 0;
  const offline = createGarminApi(
    async () => {
      offlineCalls += 1;
      throw new TypeError('network');
    },
    'https://garmin.test',
    { retryDelayMs: 0 },
  );
  await assert.rejects(offline.get('/x', token), (e: unknown) => e instanceof GarminApiError && e.status === 503);
  assert.equal(offlineCalls, 2);

  let refusedCalls = 0;
  const refused = createGarminApi(
    async () => {
      refusedCalls += 1;
      return new Response('no', { status: 401 });
    },
    'https://garmin.test',
    { retryDelayMs: 0 },
  );
  await assert.rejects(refused.exchangeKey('key-key-key-key-key'), (e: unknown) => e instanceof GarminApiError && e.status === 401 && /rechazó la clave/.test(e.message));
  assert.equal(refusedCalls, 1);
});
