import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import { act, renderHook } from '@testing-library/react-native';

import type { WeekStanding } from '@/domain/types';

import { useMondayRanking } from '../LeagueSection';

const MONDAY = '2026-10-26';
const mockPush = jest.fn();
const mockSetFlags = jest.fn();
let mockPath = '/today';
let mockFlags: { leagueSeen?: string } | null = {};
let mockStandings: WeekStanding[] = [];

jest.mock('expo-router', () => ({ router: { push: (href: string) => mockPush(href) }, usePathname: () => mockPath }));
jest.mock('@/data/queries', () => ({ useWeekStandings: () => ({ data: mockStandings }) }));
let mockFree = true;
jest.mock('@/lib/entry', () => ({ useEntry: () => 1, claimEntry: () => mockFree }));
jest.mock('@/features/today/pendingFlags', () => ({
  usePendingFlags: () => mockFlags,
  setPendingFlags: (patch: unknown) => mockSetFlags(patch),
}));

const standing = (id: string): WeekStanding => ({
  profile: { id, username: id, displayName: id, avatarUrl: null, sports: [] },
  weekStart: '2026-10-19',
  planned: 5,
  completed: 5,
  excused: 0,
  excusedDays: 0,
  avgScore: 90,
});

async function open(today: string) {
  await renderHook(() => useMondayRanking(today));
  await act(async () => {
    jest.runAllTimers();
  });
}

describe('useMondayRanking', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mockPush.mockClear();
    mockSetFlags.mockClear();
    mockPath = '/today';
    mockFlags = {};
    mockFree = true;
    mockStandings = [standing('me'), standing('a')];
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  test('on Monday, on Hoy, with a friend: opens the podium and remembers the week', async () => {
    await open(MONDAY);
    expect(mockPush).toHaveBeenCalledWith('/ranking');
    expect(mockSetFlags).toHaveBeenCalledWith({ leagueSeen: '2026-10-19' });
  });

  test('after the morning sheet it waits for the next time the app is entered', async () => {
    mockFree = false;
    await open(MONDAY);
    expect(mockPush).not.toHaveBeenCalled();
    expect(mockSetFlags).not.toHaveBeenCalled();
  });

  test('not on another day, nor twice, nor alone, nor over another screen, nor before the flags load', async () => {
    await open('2026-10-27');
    mockFlags = { leagueSeen: '2026-10-19' };
    await open(MONDAY);
    mockFlags = {};
    mockStandings = [standing('me')];
    await open(MONDAY);
    mockStandings = [standing('me'), standing('a')];
    mockPath = '/morning';
    await open(MONDAY);
    mockPath = '/today';
    mockFlags = null;
    await open(MONDAY);
    expect(mockPush).not.toHaveBeenCalled();
  });
});
