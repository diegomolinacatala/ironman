import { describe, expect, jest, test } from '@jest/globals';
import { renderHook } from '@testing-library/react-native';

import { makeWorkout } from '@/domain/__tests__/fixtures';
import type { Workout } from '@/domain/types';

import { useScoreSync } from '../effects/useScoreSync';

const TODAY = '2026-10-28';
const mockSave = jest.fn(async (_: { id: string; score: number }) => undefined);
let mockWorkouts: Workout[] = [];

jest.mock('@/data/queries', () => ({
  useWorkouts: () => ({ data: mockWorkouts }),
  useProfile: () => ({ data: { thresholds: { lthr: 170, maxHr: 190 } } }),
  useRaces: () => ({ data: [] }),
  useSetWorkoutScore: () => ({ mutateAsync: mockSave }),
}));

const done = (id: string, extra: Partial<Workout> = {}) =>
  makeWorkout({ id, status: 'completed', completed: { durationMin: 45, avgHr: 148 }, ...extra });

describe('useScoreSync', () => {
  test('stores the nota of sessions done that lack it or changed, once, and nothing else', async () => {
    mockWorkouts = [
      done('new'),
      done('stale', { completed: { durationMin: 45, avgHr: 148, score: 40 } }),
      done('same', { completed: { durationMin: 45, avgHr: 148, score: 100 } }),
      done('watch', { externalId: 'garmin:1' }),
      makeWorkout({ id: 'planned' }),
    ];
    const hook = await renderHook(() => useScoreSync(true, TODAY));
    expect(mockSave.mock.calls.map(([arg]) => arg)).toEqual([{ id: 'new', score: 100 }, { id: 'stale', score: 100 }]);
    await hook.rerender({});
    expect(mockSave).toHaveBeenCalledTimes(2);
  });

  test('does nothing while signed out', async () => {
    mockSave.mockClear();
    mockWorkouts = [done('x')];
    await renderHook(() => useScoreSync(false, TODAY));
    expect(mockSave).not.toHaveBeenCalled();
  });
});
