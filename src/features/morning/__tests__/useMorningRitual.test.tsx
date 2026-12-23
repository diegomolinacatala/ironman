/** The morning check-in opens by itself, for a new account only while it answers it, and never as the second thing of the same entry. */
import { afterEach, beforeEach, expect, jest, test } from '@jest/globals';
import { act, renderHook } from '@testing-library/react-native';
import { AppState, type AppStateStatus } from 'react-native';

import { claimEntry } from '@/lib/entry';

import { useMorningRitual } from '../useMorningRitual';

const mockPush = jest.fn();
const mockStored: Record<string, string> = {};
let changeAppState: (state: AppStateStatus) => void;

jest.mock('expo-router', () => ({ router: { push: (href: string) => mockPush(href) }, usePathname: () => '/today' }));
jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: async (key: string) => mockStored[key] ?? null,
    setItem: async (key: string, value: string) => {
      mockStored[key] = value;
    },
  },
}));

beforeEach(() => {
  jest.useFakeTimers({ now: new Date('2026-12-24T08:00:00') });
  mockPush.mockClear();
  delete mockStored['rti.morning.lastShown.v1'];
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
    changeAppState = listener as typeof changeAppState;
    return { remove: () => undefined } as ReturnType<typeof AppState.addEventListener>;
  });
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

async function enter(): Promise<void> {
  await act(async () => {
    changeAppState('background');
    changeAppState('active');
  });
  await act(async () => jest.advanceTimersByTimeAsync(1000));
}

test('waits its turn: with the entry taken by «Sobre ti» it opens on the next one, once that day', async () => {
  claimEntry();
  await renderHook(() => useMorningRitual({ today: '2026-12-24', ready: true, checkinDone: false, lastCheckin: null, newHere: false }));
  await act(async () => jest.advanceTimersByTimeAsync(1000));
  expect(mockPush).not.toHaveBeenCalled();
  await enter();
  expect(mockPush.mock.calls).toEqual([['/morning']]);
  await enter();
  expect(mockPush).toHaveBeenCalledTimes(1);
});

test('never by itself for a new account that has not answered it yet', async () => {
  await renderHook(() => useMorningRitual({ today: '2026-12-24', ready: true, checkinDone: false, lastCheckin: null, newHere: true }));
  await enter();
  expect(mockPush).not.toHaveBeenCalled();
});
