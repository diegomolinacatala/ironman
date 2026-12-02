import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import { act, renderHook } from '@testing-library/react-native';

import { PULL_START_GRACE_MS, usePullToRefresh } from '../pullToRefresh';

beforeEach(() => {
  jest.useFakeTimers();
});
afterEach(() => {
  jest.useRealTimers();
});

describe('usePullToRefresh', () => {
  test('a background refetch never turns the spinner on (the screen does not slide down)', async () => {
    const { result, rerender } = await renderHook(({ busy }: { busy: boolean }) => usePullToRefresh(() => undefined, busy), {
      initialProps: { busy: false },
    });
    await rerender({ busy: true });
    expect(result.current.refreshing).toBe(false);
  });

  test('a pull spins until the refetch it started has finished', async () => {
    const onRefresh = jest.fn();
    const { result, rerender } = await renderHook(({ busy }: { busy: boolean }) => usePullToRefresh(onRefresh, busy), {
      initialProps: { busy: false },
    });
    await act(async () => result.current.onRefresh());
    expect(onRefresh).toHaveBeenCalledTimes(1);
    expect(result.current.refreshing).toBe(true);
    await rerender({ busy: true });
    await act(async () => {
      jest.advanceTimersByTime(PULL_START_GRACE_MS * 3);
    });
    expect(result.current.refreshing).toBe(true);
    await rerender({ busy: false });
    expect(result.current.refreshing).toBe(false);
  });

  test('a pull whose refetch never starts stops after a short grace', async () => {
    const { result } = await renderHook(() => usePullToRefresh(() => undefined, false));
    await act(async () => result.current.onRefresh());
    expect(result.current.refreshing).toBe(true);
    await act(async () => {
      jest.advanceTimersByTime(PULL_START_GRACE_MS);
    });
    expect(result.current.refreshing).toBe(false);
  });
});
