/** «Sobre ti» full screen on every entry of the app until the required questions are answered. */
import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import { act, renderHook } from '@testing-library/react-native';
import { AppState, type AppStateStatus } from 'react-native';

import { EMPTY_ATHLETE_CONTEXT } from '@/domain/athleteContext';
import type { AthleteContext } from '@/domain/types';
import { claimEntry } from '@/lib/entry';

import { applyAnswer, finish, questionsFor } from '../interviewModel';
import { useContextPrompt } from '../useContextPrompt';

const SPORTS = ['swim', 'bike', 'run'] as const;
const ONBOARDED = '2026-10-01T10:00:00.000Z';
const NO_PURPOSE = finish({
  ...EMPTY_ATHLETE_CONTEXT,
  answered: questionsFor(EMPTY_ATHLETE_CONTEXT, SPORTS).map((q) => q.id).filter((id) => id !== 'purpose'),
});

const mockPush = jest.fn();
let mockPath: string;
let mockQuery: { data: unknown; isSuccess: boolean; isFetching: boolean };
let listeners: ((state: AppStateStatus) => void)[];
const changeAppState = (state: AppStateStatus) => listeners.forEach((l) => l(state));

jest.mock('expo-router', () => ({ router: { push: (href: string) => mockPush(href) }, usePathname: () => mockPath }));
jest.mock('@/data/queries', () => ({ useProfile: () => mockQuery }));

function profile(athleteContext: AthleteContext | null, onboardedAt: string | null = ONBOARDED): void {
  mockQuery = { data: { sports: [...SPORTS], onboardedAt, athleteContext }, isSuccess: true, isFetching: false };
}

/** Out to the background and back: a new entry (the module remembers the last one between tests). */
async function enter(): Promise<void> {
  await act(async () => {
    changeAppState('background');
    changeAppState('active');
  });
  await act(async () => jest.runAllTimers());
}

const mount = () => renderHook(() => useContextPrompt());

beforeEach(() => {
  jest.useFakeTimers();
  mockPush.mockClear();
  mockPath = '/today';
  profile(null);
  listeners = [];
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
    listeners.push(listener as (state: AppStateStatus) => void);
    return { remove: () => undefined } as ReturnType<typeof AppState.addEventListener>;
  });
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('useContextPrompt', () => {
  test('opens at launch and on every later entry, once in each', async () => {
    const view = await mount();
    await act(async () => jest.runAllTimers());
    expect(mockPush.mock.calls).toEqual([['/about-you']]);

    // Closed with «Ahora no»: back on Hoy, and looking at the notification centre is not leaving the app.
    mockPath = '/about-you';
    await view.rerender(undefined);
    mockPath = '/week';
    await view.rerender(undefined);
    await act(async () => {
      changeAppState('inactive');
      changeAppState('active');
    });
    await act(async () => jest.runAllTimers());
    expect(mockPush).toHaveBeenCalledTimes(1);

    await enter();
    expect(mockPush).toHaveBeenCalledTimes(2);
  });

  test('Hoy is mounted twice when the app starts at «/»: still one screen, so one «Ahora no» closes it', async () => {
    await mount();
    await mount();
    await enter();
    expect(mockPush).toHaveBeenCalledTimes(1);
  });

  test('«Ahora no» at sign-up lasts until the next entry', async () => {
    claimEntry();
    await mount();
    await act(async () => jest.runAllTimers());
    expect(mockPush).not.toHaveBeenCalled();
    await enter();
    expect(mockPush).toHaveBeenCalledTimes(1);
  });

  test('an interview finished without the purpose opens it; with the required ones answered, never again', async () => {
    profile(NO_PURPOSE);
    const view = await mount();
    await enter();
    expect(mockPush).toHaveBeenCalledTimes(1);
    const answered = applyAnswer(NO_PURPOSE, 'purpose', { choice: 'race' });
    // The same right after signing up: the optional questions are still unanswered.
    for (const ctx of [answered, { ...answered, completedAt: null, answered: ['purpose', 'level', 'days', 'limitations', 'time'] }]) {
      profile(ctx);
      await view.rerender(undefined);
      await enter();
    }
    expect(mockPush).toHaveBeenCalledTimes(1);
  });

  test('not over another screen, nor before sign-up ends, nor with a profile still refreshing', async () => {
    mockPath = '/workout/w1';
    const view = await mount();
    await enter();
    mockPath = '/today';
    profile(null, null);
    await view.rerender(undefined);
    await enter();
    profile(null);
    mockQuery.isFetching = true;
    await view.rerender(undefined);
    await enter();
    expect(mockPush).not.toHaveBeenCalled();
    // The refresh ends: now it knows what is really unanswered.
    mockQuery = { ...mockQuery, isFetching: false };
    await view.rerender(undefined);
    await act(async () => jest.runAllTimers());
    expect(mockPush).toHaveBeenCalledTimes(1);
  });
});
