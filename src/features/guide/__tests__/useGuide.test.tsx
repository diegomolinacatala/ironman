import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import { act, renderHook, waitFor } from '@testing-library/react-native';

import { EMPTY_ATHLETE_CONTEXT } from '@/domain/athleteContext';
import { addDays } from '@/domain/dates';
import { readUserJson } from '@/integrations/deviceState';

import type { GuideState } from '../guideModel';
import { resetGuide, startGuide } from '../guideStore';
import { useGuide, useGuideVisits, type GuideStep } from '../useGuide';

const DAY = '2026-12-23';
let mockEntry = 100;
let mockPath = '/today';
let mockParams: { view?: string } = {};
const mockPush = jest.fn();
const mockWorkouts = [{ id: 'w1', status: 'planned', sport: 'run', date: DAY, startTime: '18:00' }];
const mockProfile = { sports: ['run'], athleteContext: { ...EMPTY_ATHLETE_CONTEXT, purpose: 'fitness' } };

jest.mock('@react-native-async-storage/async-storage', () => jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('expo-router', () => ({
  router: { push: (href: string) => mockPush(href) },
  usePathname: () => mockPath,
  useGlobalSearchParams: () => mockParams,
}));
jest.mock('@/lib/entry', () => ({ useEntry: () => mockEntry }));
jest.mock('@/data/context', () => ({ useAuth: () => ({ session: { userId: 'u1' } }) }));
jest.mock('@/data/queries', () => {
  const query = <T,>(data: T) => ({ data, isFetching: false });
  const none: unknown[] = [];
  return {
    useProfile: () => query(mockProfile),
    useWorkouts: () => query(mockWorkouts),
    useIntegrations: () => query(none),
    useFriends: () => query(none),
  };
});
jest.mock('@/integrations/hooks', () => ({
  useHealthIntegration: () => ({ loaded: true, enabled: false }),
  useNotificationPermission: () => ({ status: 'undetermined' }),
}));
jest.mock('@/integrations/calendar/trainingCalendar', () => ({ useTrainingCalendar: () => ({ enabled: false }) }));

const stored = () => readUserJson<GuideState | null>('guide', 'u1', null);
const lessonId = (step: GuideStep | null) => (step?.kind === 'lesson' ? step.lesson.id : (step?.key ?? null));

beforeEach(async () => {
  jest.clearAllMocks();
  mockEntry += 1;
  mockPath = '/today';
  mockParams = {};
  resetGuide();
  await startGuide('u1', DAY);
});

describe('useGuide', () => {
  test('whoever did not sign up on this device has no guide', async () => {
    resetGuide(null, 'u1');
    const { result } = await renderHook(() => useGuide(DAY, false));
    expect(result.current).toBeNull();
  });

  test('after signing up: one lesson; tried, the next one waits for another entry', async () => {
    const { result, rerender } = await renderHook(() => useGuide(DAY, false));
    expect(lessonId(result.current)).toBe('workout');
    await act(async () => {
      if (result.current?.kind === 'lesson') result.current.open();
    });
    expect(mockPush).toHaveBeenCalledWith('/workout/w1');
    expect(result.current).toBeNull();
    mockEntry += 1;
    await rerender(undefined);
    expect(lessonId(result.current)).toBe('talk');
    expect((await stored())?.past).toEqual(['workout']);
  });

  test('closed, it says nothing more until tomorrow', async () => {
    const { result, rerender } = await renderHook((day: string) => useGuide(day, false), { initialProps: DAY });
    await act(async () => result.current?.close());
    mockEntry += 1;
    await rerender(DAY);
    expect(result.current).toBeNull();
    mockEntry += 1;
    await rerender(addDays(DAY, 1));
    expect(lessonId(result.current)).toBe('talk');
  });

  test('every two lessons, a question that one tap answers; closed, another day brings a different one', async () => {
    const { result, rerender } = await renderHook((day: string) => useGuide(day, false), { initialProps: addDays(DAY, 1) });
    for (let i = 0; i < 2; i++) {
      await act(async () => {
        if (result.current?.kind === 'lesson') result.current.open();
      });
      mockEntry += 1;
      await rerender(addDays(DAY, 1));
    }
    expect(result.current).toMatchObject({ kind: 'question', question: { id: 'occupation' } });
    await act(async () => result.current?.close());
    expect(result.current).toBeNull();
    expect((await stored())?.past).toContain('q:occupation');
  });

  test('something else is asking: it goes first, and the guide says nothing', async () => {
    const { result, rerender } = await renderHook((quiet: boolean) => useGuide(DAY, quiet), { initialProps: true });
    expect(result.current).toBeNull();
    expect((await stored())?.current).toBeNull();
    await rerender(false);
    expect(lessonId(result.current)).toBe('workout');
  });

  test('five days later it is over', async () => {
    const { result } = await renderHook(() => useGuide(addDays(DAY, 5), false));
    expect(result.current).toBeNull();
    await waitFor(async () => expect((await stored())?.ended).toBe(true));
  });
});

describe('useGuideVisits', () => {
  test('opening the screen of a lesson by any way teaches it', async () => {
    mockPath = '/week';
    mockParams = { view: 'general' };
    await renderHook(() => useGuideVisits());
    await waitFor(async () => expect((await stored())?.past).toEqual(['season']));
  });
});
