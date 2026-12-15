import { describe, expect, jest, test } from '@jest/globals';
import { renderHook } from '@testing-library/react-native';

import { addDays, startOfWeek, todayISO, weekRange } from '@/domain/dates';
import type { DateRange, WeekPlan } from '@/domain/types';
import { makeProfile, makeRace } from '@/features/workouts/__tests__/fixtures';

import { useWeekData } from '../useWeekData';
import { weekPhaseOf } from '../weekModel';

const mockToday = todayISO();
const monday = startOfWeek(mockToday);
const mockRaces = [makeRace({ date: addDays(monday, 7 * 20 + 6) })];
const mockProfile = makeProfile();
const mockPlans: WeekPlan[] = [
  { weekStart: monday, kind: 'push', targetMinutes: null, note: 'Puente', source: 'manual', updatedAt: '2026-11-09T08:00:00Z' },
];
const mockWeekPlans = jest.fn((_range: DateRange) => mockPlans);
const mockLifeEvents = jest.fn((_range: DateRange) => [] as unknown[]);

jest.mock('@/data/context', () => ({ useAuth: () => ({ session: { userId: 'user-me' } }) }));
jest.mock('@/data/queries', () => {
  const ok = <T,>(data: T) => ({ data, isLoading: false, isRefetching: false, error: null, refetch: jest.fn(async () => undefined) });
  return {
    useWorkouts: () => ok([]),
    useLifeEvents: (range: DateRange) => ok(mockLifeEvents(range)),
    useBusyBlocks: () => ok([]),
    useJointSessions: () => ok([]),
    useRaces: () => ok(mockRaces),
    useProfile: () => ok(mockProfile),
    useWeekPlans: (range: DateRange) => ok(mockWeekPlans(range)),
    useCheckins: () => ok([{ date: mockToday, stress: 4 }]),
    // No watch data: no stress-and-sleep signal.
    useMetrics: () => ok([]),
  };
});

describe('useWeekData', () => {
  test('loads imprevistos far enough back for a cardiac block and its return (21 days)', async () => {
    await renderHook(() => useWeekData(monday));
    expect(mockLifeEvents).toHaveBeenCalledWith({ from: addDays(monday, -21), to: weekRange(monday).to });
  });

  test("loads the week's plan and exposes the adjusted phase and objective", async () => {
    const { result } = await renderHook(() => useWeekData(monday));
    expect(mockWeekPlans).toHaveBeenCalledWith(weekRange(monday));
    const expected = weekPhaseOf(monday, mockRaces, mockProfile, mockPlans);
    expect(result.current.weekPlan).toEqual(mockPlans[0]);
    expect(result.current.phase).toEqual(expected.phase);
    expect(result.current.phase?.focus).toContain('más volumen');
    expect(result.current.targetHours).toBe(expected.targetHours);
    expect(result.current.targetHours).toBeGreaterThan(weekPhaseOf(monday, mockRaces, mockProfile, []).targetHours ?? 0);
    // Today's check-in stress reaches the planner (≥ 4 slows the ramp).
    expect(result.current.checkinStress).toBe(4);
  });
});
