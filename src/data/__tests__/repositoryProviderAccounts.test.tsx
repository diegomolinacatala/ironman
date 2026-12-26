/**
 * The provider's cache and bridges follow the signed-in account: another account signing in straight
 * over the first one (no sign-out in between) starts from an empty cache and its own realtime channel.
 */
import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, render } from '@testing-library/react-native';

import { RepositoryProvider, queryClient } from '../RepositoryProvider';
import type { AuthSession } from '../repository';

type Listener = (session: AuthSession | null) => void;

const mockListeners: Listener[] = [];
const mockSubscribe = jest.fn((_onChange: unknown) => jest.fn());
let mockInitial: AuthSession | null = null;

jest.mock('../createRepository', () => ({
  createRepository: () => ({
    auth: {
      getSession: async () => mockInitial,
      onAuthChange: (listener: Listener) => {
        mockListeners.push(listener);
        return () => undefined;
      },
    },
    subscribe: (onChange: unknown) => mockSubscribe(onChange),
  }),
}));
jest.mock('../offline/useOfflineSync', () => ({ OfflineSyncBridge: () => null }));

const session = (userId: string): AuthSession => ({ userId, email: `${userId}@x.test` }) as AuthSession;

beforeEach(() => {
  mockListeners.length = 0;
  mockSubscribe.mockClear();
  queryClient.clear();
  mockInitial = session('a');
});

afterEach(() => queryClient.clear());

describe('RepositoryProvider with several accounts', () => {
  test('another account signing in over the first one clears the cache and opens its own realtime channel', async () => {
    await render(<RepositoryProvider>{null}</RepositoryProvider>);
    await act(async () => undefined);
    expect(mockSubscribe).toHaveBeenCalledTimes(1);
    queryClient.setQueryData(['workouts'], ['of account a']);
    await act(async () => mockListeners.forEach((listener) => listener(session('b'))));
    expect(queryClient.getQueryData(['workouts'])).toBeUndefined();
    expect(mockSubscribe).toHaveBeenCalledTimes(2);
  });

  test('the same account refreshing its session keeps the cache', async () => {
    await render(<RepositoryProvider>{null}</RepositoryProvider>);
    await act(async () => undefined);
    queryClient.setQueryData(['workouts'], ['of account a']);
    await act(async () => mockListeners.forEach((listener) => listener(session('a'))));
    expect(queryClient.getQueryData(['workouts'])).toEqual(['of account a']);
    expect(mockSubscribe).toHaveBeenCalledTimes(1);
  });

  test('signing out leaves nothing of the strength sessions on the phone, and touches nothing else', async () => {
    const gym = ['rti.gym.athlete.v1', 'rti.gym.current.v1', 'rti.gym.liveSetup.v1', 'rti.gym.live.v1.a.123'];
    for (const key of [...gym, 'rti.health.enabled']) await AsyncStorage.setItem(key, '"x"');
    await render(<RepositoryProvider>{null}</RepositoryProvider>);
    await act(async () => undefined);
    expect(await AsyncStorage.getItem(gym[0]!)).toBe('"x"');
    await act(async () => mockListeners.forEach((listener) => listener(null)));
    for (const key of gym) expect(await AsyncStorage.getItem(key)).toBeNull();
    expect(await AsyncStorage.getItem('rti.health.enabled')).toBe('"x"');
  });
});
