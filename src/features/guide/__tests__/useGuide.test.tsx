import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import { act, renderHook, waitFor } from '@testing-library/react-native';

import { EMPTY_ATHLETE_CONTEXT } from '@/domain/athleteContext';
import { addDays } from '@/domain/dates';
import { readUserJson } from '@/integrations/deviceState';

import { learn, type GuideState } from '../guideModel';
import { readGuide, resetGuide, startGuide, updateGuide } from '../guideStore';
import { useTour } from '../tour';
import { useGuide, useGuideVisits, type GuideStep } from '../useGuide';

const DAY = '2026-12-23';
let mockEntry = 100;
let mockPath = '/today';
let mockParams: { view?: string } = {};
const mockPush = jest.fn();
const mockNavigate = jest.fn();
const mockRange = jest.fn();
const mockWorkouts = [{ id: 'w1', status: 'planned', sport: 'run', date: '2026-12-26', startTime: '18:00' }];
const REQUIRED = ['purpose', 'level', 'aim', 'days', 'limitations', 'time'];
let mockProfile = { sports: ['run'], athleteContext: { ...EMPTY_ATHLETE_CONTEXT, purpose: 'fitness', answered: REQUIRED } };

jest.mock('@react-native-async-storage/async-storage', () => jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('expo-router', () => ({
  router: { push: (href: string) => mockPush(href), navigate: (href: string) => mockNavigate(href) },
  usePathname: () => mockPath,
  useGlobalSearchParams: () => mockParams,
}));
jest.mock('@/lib/entry', () => ({ useEntry: () => mockEntry, claimEntry: () => true }));
jest.mock('@/data/context', () => ({ useAuth: () => ({ session: { userId: 'u1' }, mode: 'demo' }) }));
jest.mock('@/data/queries', () => {
  const query = <T,>(data: T, isError = false) => ({ data, isFetching: false, isError });
  const none: unknown[] = [];
  return {
    useProfile: () => query(mockProfile),
    useWorkouts: (range: { from: string }) => {
      mockRange(range.from);
      return query(mockWorkouts);
    },
    useRaces: () => query(none),
    useIntegrations: () => query(none),
    // A list that cannot be read never silences the guide.
    useFriends: () => query(undefined, true),
  };
});
jest.mock('@/integrations/hooks', () => ({ useHealthIntegration: () => ({ loaded: true, enabled: false }) }));

const stored = () => readUserJson<GuideState | null>('guide', 'u1', null);
const lessonId = (step: GuideStep | null) => (step?.kind === 'lesson' ? step.lesson.id : (step?.key ?? null));

beforeEach(async () => {
  jest.clearAllMocks();
  mockEntry += 1;
  mockPath = '/today';
  mockParams = {};
  mockProfile = { ...mockProfile, athleteContext: { ...mockProfile.athleteContext, answered: REQUIRED } };
  resetGuide();
  await startGuide('u1', DAY);
  updateGuide((s) => ({ ...s, tour: false }));
});

describe('useGuide', () => {
  test('whoever did not sign up on this device has no guide', async () => {
    resetGuide(null, 'u1');
    const { result } = await renderHook(() => useGuide(DAY, false));
    expect(result.current).toBeNull();
  });

  const open = async (result: { current: GuideStep | null }) =>
    act(async () => {
      if (result.current?.kind === 'lesson') result.current.open();
    });

  test('after signing up: one lesson; tried, the next one waits for another entry', async () => {
    const { result, rerender } = await renderHook(() => useGuide(DAY, false));
    expect(lessonId(result.current)).toBe('zones');
    await open(result);
    expect(mockPush).toHaveBeenCalledWith('/workout/w1');
    expect(result.current).toBeNull();
    mockEntry += 1;
    await rerender(undefined);
    expect(lessonId(result.current)).toBe('move');
    expect((await stored())?.past).toEqual([{ id: 'zones', done: true }]);
  });

  test('a tab is switched to, not stacked, and a gesture on this very screen is just read', async () => {
    await act(async () => updateGuide((s) => learn(s, 'zones')));
    const { result, rerender } = await renderHook(() => useGuide(DAY, false));
    expect(lessonId(result.current)).toBe('move');
    await open(result);
    expect(mockNavigate).toHaveBeenCalledWith('/week');
    expect(result.current).toBeNull();
    mockEntry += 1;
    await rerender(undefined);
    expect(lessonId(result.current)).toBe('aside');
    await open(result);
    expect(mockPush).not.toHaveBeenCalled();
    expect((await stored())?.past.map((l) => l.id)).toEqual(['zones', 'move', 'aside']);
  });

  test('closed, it says nothing more until tomorrow', async () => {
    const { result, rerender } = await renderHook((day: string) => useGuide(day, false), { initialProps: DAY });
    await act(async () => result.current?.close());
    mockEntry += 1;
    await rerender(DAY);
    expect(result.current).toBeNull();
    mockEntry += 1;
    await rerender(addDays(DAY, 1));
    expect(lessonId(result.current)).toBe('move');
  });

  test('after two lessons, another day, a question that one tap answers', async () => {
    await act(async () => ['zones', 'move', 'aside'].forEach((id) => updateGuide((s) => learn(s, id))));
    const { result } = await renderHook(() => useGuide(addDays(DAY, 1), false));
    expect(result.current).toMatchObject({ kind: 'question', question: { id: 'occupation' } });
  });

  test('a question left there yesterday gives way at once, not on the second visit', async () => {
    await act(async () => ['zones', 'move', 'aside', 'event', 'meal', 'widget', 'look'].forEach((id) => updateGuide((s) => learn(s, id))));
    const { result, rerender } = await renderHook((day: string) => useGuide(day, false), { initialProps: addDays(DAY, 1) });
    expect(lessonId(result.current)).toBe('q:occupation');
    mockEntry += 1;
    await rerender(addDays(DAY, 2));
    expect(result.current).toMatchObject({ kind: 'question', question: { id: 'weekend' } });
  });

  test('with the required questions put off it still teaches, but asks nothing else', async () => {
    mockProfile = { ...mockProfile, athleteContext: { ...mockProfile.athleteContext, answered: ['purpose'] } };
    await act(async () => ['zones', 'move', 'aside'].forEach((id) => updateGuide((s) => learn(s, id))));
    const { result } = await renderHook(() => useGuide(addDays(DAY, 1), false));
    expect(lessonId(result.current)).toBe('event');
  });

  test('something else is pending: it goes first, and the guide says nothing', async () => {
    const { result, rerender } = await renderHook((quiet: boolean) => useGuide(DAY, quiet), { initialProps: true });
    expect(result.current).toBeNull();
    expect((await stored())?.current).toBeNull();
    await rerender(false);
    expect(lessonId(result.current)).toBe('zones');
  });

  test('a session marked once is learnt for good, even when that week is over', async () => {
    const one = mockWorkouts[0]!;
    one.status = 'completed';
    await renderHook(() => useGuide('2026-12-26', false));
    expect((await stored())?.past).toContainEqual({ id: 'done', done: true });
    one.status = 'planned';
  });

  test('a sign-up with the clock ahead is over for good, not waiting for that day', async () => {
    await startGuide('u1', '2099-01-01');
    expect((await readGuide('u1'))?.startedOn.slice(0, 2)).toBe('20');
    expect((await stored())!.startedOn < '2099-01-01').toBe(true);
  });

  test('nothing is spent under another screen: it waits for Hoy to be in front', async () => {
    mockPath = '/workout/w1';
    const { result, rerender } = await renderHook(() => useGuide(DAY, false));
    expect(result.current).toBeNull();
    expect((await stored())?.current).toBeNull();
    mockPath = '/today';
    await rerender(undefined);
    expect(lessonId(result.current)).toBe('zones');
  });

  test('the quick tour goes first, and the lessons wait for another entry', async () => {
    await act(async () => startGuide('u1', DAY));
    const both = await renderHook(() => ({ guide: useGuide(DAY, false), tour: useTour(true) }));
    expect(both.result.current.guide).toBeNull();
    const ask = both.result.current.tour;
    await act(async () => (ask?.kind === 'ask' ? ask.skip() : undefined));
    expect((await stored())?.tour).toBe(false);
    expect(both.result.current.guide).toBeNull();
    mockEntry += 1;
    await both.rerender(undefined);
    expect(lessonId(both.result.current.guide)).toBe('zones');
  });

  test('what was trained since the sign-up still counts on Monday', async () => {
    await startGuide('u1', '2026-12-26');
    await renderHook(() => useGuide('2026-12-28', false));
    expect(mockRange).toHaveBeenLastCalledWith('2026-12-26');
  });

  test('the last day says goodbye and points at the rest; the sixth, nothing', async () => {
    const { result, rerender } = await renderHook((day: string) => useGuide(day, false), { initialProps: addDays(DAY, 4) });
    expect(lessonId(result.current)).toBe('guide');
    mockEntry += 1;
    await rerender(addDays(DAY, 5));
    expect(result.current).toBeNull();
  });
});

describe('useGuideVisits', () => {
  test('opening the screen of a lesson by any way teaches it', async () => {
    mockPath = '/week';
    mockParams = { view: 'general' };
    await renderHook(() => useGuideVisits());
    await waitFor(async () => expect((await stored())?.past).toEqual([{ id: 'season', done: true }]));
  });
});
