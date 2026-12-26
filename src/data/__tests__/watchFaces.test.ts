/// <reference types="jest" />
import { createSupabaseRepository } from '../supabase/SupabaseRepository';
import { resetStorage, signedInRepo } from './demoTestUtils';
import { fakeClient } from './supabaseFake';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('../demo/rulesCoach', () => ({ runRulesCoach: jest.fn() }));

beforeEach(resetStorage);

it('demo: links a watch and removes it', async () => {
  const repo = await signedInRepo();
  await expect(repo.listWatchFaces()).resolves.toEqual([]);
  await repo.linkWatchFace('K7QF3MZ8');
  const [watch] = await repo.listWatchFaces();
  expect(watch).toEqual({ id: expect.any(String), linkedAt: expect.any(String), lastSeenAt: expect.any(String) });
  await repo.removeWatchFace(watch?.id ?? '');
  await expect(repo.listWatchFaces()).resolves.toEqual([]);
  await repo.store.dispose();
});

it('supabase: asks only for the columns the athlete may read, and links by code', async () => {
  const { client, calls } = fakeClient({
    watch_faces: { data: [{ id: 'w1', linked_at: '2026-12-24T10:00:00Z', last_seen_at: '2026-12-24T10:05:00Z' }], error: null },
    'rpc:link_watch_face': { data: null, error: null },
  });
  const repo = createSupabaseRepository({ client });
  await expect(repo.listWatchFaces()).resolves.toEqual([{ id: 'w1', linkedAt: '2026-12-24T10:00:00Z', lastSeenAt: '2026-12-24T10:05:00Z' }]);
  await repo.linkWatchFace('K7QF3MZ8');
  expect(JSON.stringify(calls)).toContain('id, linked_at, last_seen_at');
  expect(JSON.stringify(calls)).toContain('{"p_code":"K7QF3MZ8"}');
});
