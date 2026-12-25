/** The exercises of a session without connection: they show at once, wait on the phone and are sent once. */
import { beforeEach, expect, jest, test } from '@jest/globals';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import type { LiveSession } from '@/domain/gym/live';
import type { ExerciseLog, ExerciseLogDraft } from '@/domain/gym/types';

import { AuthContext, RepositoryContext } from '../context';
import { getOfflineItems, loadOfflineQueue, offlineWritesSettled, resetOfflineQueueForTests } from '../offline/offlineQueue';
import { OfflineSyncBridge, requestOfflineFlush } from '../offline/useOfflineSync';
import { useExerciseLogs, useGymLive, useSaveExerciseLogs } from '../queries';
import { RepositoryError, type Repository } from '../repository';

const ME = 'me';
const LOG: ExerciseLogDraft = { sessionId: 's1', workoutId: null, date: '2026-12-27', exerciseId: 'plank', sets: [{ sec: 40 }], targetReps: null, feel: 'ok' };

const server = { online: true, logs: [] as ExerciseLog[], live: { id: 'l1', status: 'done', version: 1 } as LiveSession };
let liveChanged: () => void = () => undefined;
const repo = {
  mode: 'supabase',
  listExerciseLogs: jest.fn(async () => server.logs),
  saveExerciseLogs: jest.fn(async (logs: ExerciseLogDraft[]) => {
    if (!server.online) throw new RepositoryError('network', 'Sin conexión.');
    server.logs = logs.map((log) => ({ ...log, id: 'row', createdAt: '2026-12-27T10:00:00Z' }));
  }),
  getLive: jest.fn(async () => server.live),
  subscribeLive: jest.fn((_id: string, onChange: () => void) => {
    liveChanged = onChange;
    return () => undefined;
  }),
};

function wrapper() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { gcTime: Infinity } } });
  return function Providers({ children }: { children: ReactNode }) {
    return (
      <RepositoryContext.Provider value={repo as unknown as Repository}>
        <AuthContext.Provider value={{ session: { userId: ME, email: null }, isLoading: false }}>
          <QueryClientProvider client={client}>
            <OfflineSyncBridge userId={ME} retryDelaysMs={[60_000]} />
            {children}
          </QueryClientProvider>
        </AuthContext.Provider>
      </RepositoryContext.Provider>
    );
  };
}

beforeEach(async () => {
  jest.clearAllMocks();
  resetOfflineQueueForTests();
  await AsyncStorage.clear();
  server.online = true;
  server.logs = [];
});

test('logs saved without connection count at once, survive a restart and are sent when it is back', async () => {
  const { result } = await renderHook(() => ({ logs: useExerciseLogs(), other: useExerciseLogs({ from: '2026-12-01', to: '2026-12-02' }), save: useSaveExerciseLogs() }), { wrapper: wrapper() });
  await waitFor(() => expect(result.current.logs.data).toEqual([]));
  server.online = false;
  await act(async () => {
    await result.current.save.mutateAsync([LOG]);
    await result.current.save.mutateAsync([{ ...LOG, sets: [{ sec: 50 }] }]);
  });
  expect(getOfflineItems(ME).map((i) => i.key)).toEqual(['gym:s1']);
  expect(result.current.logs.data).toMatchObject([{ exerciseId: 'plank', sets: [{ sec: 50 }] }]);
  expect(result.current.other.data).toEqual([]);

  await offlineWritesSettled();
  await act(async () => {
    resetOfflineQueueForTests();
    await loadOfflineQueue(ME);
  });
  expect(getOfflineItems(ME)).toHaveLength(1);

  server.online = true;
  await act(async () => requestOfflineFlush());
  await waitFor(() => expect(getOfflineItems(ME)).toHaveLength(0));
  await waitFor(() => expect(result.current.logs.data).toMatchObject([{ id: 'row', sets: [{ sec: 50 }] }]));
});

test('a set the server would refuse fails in the screen, not in the queue', async () => {
  const { result } = await renderHook(() => useSaveExerciseLogs(), { wrapper: wrapper() });
  server.online = false;
  await act(async () => {
    await expect(result.current.mutateAsync([{ ...LOG, sets: [{ kg: -5 }] }])).rejects.toMatchObject({ code: 'validation' });
  });
  expect(getOfflineItems(ME)).toHaveLength(0);
});

test('a joint session is read again when it changes', async () => {
  const { result } = await renderHook(() => useGymLive('l1'), { wrapper: wrapper() });
  await waitFor(() => expect(result.current.data?.version).toBe(1));
  server.live = { ...server.live, version: 2 };
  await act(async () => liveChanged());
  await waitFor(() => expect(result.current.data?.version).toBe(2));
});
