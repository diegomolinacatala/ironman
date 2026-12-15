import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import { act, renderHook } from '@testing-library/react-native';
import { AppState } from 'react-native';

import { useToday } from '../useToday';

type Listener = (state: string) => void;

function lastListener(): Listener {
  const calls = (AppState.addEventListener as unknown as jest.Mock<(type: string, cb: Listener) => unknown>).mock.calls;
  const call = calls.filter(([type]) => type === 'change').at(-1);
  if (!call) throw new Error('no AppState listener');
  return call[1];
}

describe('useToday', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  test('moves to the next day at local midnight', async () => {
    jest.setSystemTime(new Date(2026, 11, 15, 23, 59, 30));
    const { result } = await renderHook(() => useToday());
    expect(result.current).toBe('2026-12-15');
    await act(async () => {
      jest.advanceTimersByTime(31_000);
    });
    expect(result.current).toBe('2026-12-16');
  });

  test('catches up when the app comes back to the foreground the next day', async () => {
    jest.setSystemTime(new Date(2026, 11, 15, 22, 0, 0));
    const { result } = await renderHook(() => useToday());
    jest.setSystemTime(new Date(2026, 11, 16, 7, 0, 0));
    await act(async () => {
      lastListener()('active');
    });
    expect(result.current).toBe('2026-12-16');
  });

  test('removes its listener and timer on unmount', async () => {
    jest.setSystemTime(new Date(2026, 11, 15, 12, 0, 0));
    const { unmount } = await renderHook(() => useToday());
    const results = (AppState.addEventListener as unknown as jest.Mock<() => { remove: jest.Mock }>).mock.results;
    const remove = (results[0]?.value as { remove: jest.Mock } | undefined)?.remove;
    const clear = jest.spyOn(global, 'clearTimeout');
    await unmount();
    expect(clear).toHaveBeenCalled();
    expect(remove).toHaveBeenCalled();
  });
});
