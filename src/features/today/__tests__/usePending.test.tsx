import { expect, jest, test } from '@jest/globals';
import { renderHook } from '@testing-library/react-native';

import type { TodayData } from '../useTodayData';
import { usePending } from '../usePending';

let mockNewcomer = false;
let mockNudge = 'missed';
let mockRelief: object | null = null;
let mockQuestion: object | null = null;
jest.mock('@/features/guide/stage', () => ({ useNewcomer: () => mockNewcomer }));
jest.mock('@/features/week/useWeekData', () => ({ useWeekData: () => ({ lifeEvents: [] }) }));
jest.mock('@/features/week/usePlanWeek', () => ({ minutesNow: () => 0 }));
jest.mock('@/features/week/weekReliefModel', () => ({ weekReliefQuestion: () => mockRelief }));
jest.mock('@/features/weekQuestions/TodayQuestions', () => ({ useTodayQuestion: () => mockQuestion }));
jest.mock('../useAdaptNudge', () => ({ useAdaptNudge: () => ({ nudge: { kind: mockNudge }, message: null }) }));
jest.mock('../pendingFlags', () => ({ usePendingFlags: () => ({}) }));

const data = { today: '2026-12-25', weekStart: '2026-12-21', isLoading: false, checkinDone: true, invites: [], proposals: [] } as unknown as TodayData;

test('missed sessions are offered again, but never held against whoever has just arrived', async () => {
  const { result, rerender } = await renderHook(() => usePending(data));
  expect(result.current.items.map((i) => i.kind)).toEqual(['adapt']);
  mockNewcomer = true;
  await rerender(undefined);
  expect(result.current.items).toEqual([]);
});

test('coming back after a week away is one question, not three', async () => {
  mockNewcomer = false;
  mockRelief = {};
  mockQuestion = { kind: 'sunday', node: null };
  const { result, rerender } = await renderHook(() => usePending({ ...data }));
  expect(result.current.items.map((i) => i.kind)).toEqual(['relief', 'adapt', 'question']);
  mockNudge = 'return';
  await rerender(undefined);
  expect(result.current.items.map((i) => i.kind)).toEqual(['adapt']);
});
