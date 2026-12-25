/** Sharing the heart rate: asked once, alone, and only a yes shares it. */
import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react-native';
import { AppState, type AppStateStatus } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import HeartRateScreen from '@/app/heart-rate';
import { EMPTY_ATHLETE_CONTEXT } from '@/domain/athleteContext';
import { finish, questionsFor } from '@/features/context/interviewModel';
import { resetPendingFlags, setPendingFlags } from '@/features/today/pendingFlags';

import { useHeartRatePrompt } from '../useHeartRatePrompt';

const SPORTS = ['swim', 'bike', 'run'] as const;
const TUESDAY = '2026-10-27';
const ANSWERED = finish({ ...EMPTY_ATHLETE_CONTEXT, answered: questionsFor(EMPTY_ATHLETE_CONTEXT, SPORTS).map((q) => q.id) });
const PROFILE = { id: 'me', sports: [...SPORTS], onboardedAt: '2026-10-01T10:00:00.000Z', athleteContext: ANSWERED as unknown, visibility: 'full', shareHeartRate: undefined as boolean | undefined };

const mockPush = jest.fn();
const mockBack = jest.fn();
const mockStored = jest.fn();
const mockUpdate = jest.fn<(patch: unknown) => Promise<void>>();
let mockPath: string;
let mockProfile: typeof PROFILE;
let listeners: ((state: AppStateStatus) => void)[];

jest.mock('expo-router', () => ({
  router: { push: (href: string) => mockPush(href), back: () => mockBack(), canGoBack: () => true },
  usePathname: () => mockPath,
  Stack: { Screen: () => null },
}));
jest.mock('@/lib/storage', () => ({ readJson: async () => ({}), writeJson: async (...args: unknown[]) => mockStored(...args) }));
jest.mock('@/data/context', () => ({ useAuth: () => ({ session: { userId: 'me' } }) }));
jest.mock('@/data/queries', () => ({
  useProfile: () => ({ data: mockProfile, isSuccess: true, isFetching: false }),
  useUpdateProfile: () => ({ mutateAsync: mockUpdate, isPending: false }),
}));

let mockBusy = false;
const mount = (today = TUESDAY, ready = true) => renderHook(() => useHeartRatePrompt({ today, ready, busy: mockBusy }));
const wait = (ms = 5000) => act(async () => jest.advanceTimersByTime(ms));
/** Out to the background and back. */
async function enter(): Promise<void> {
  await act(async () => {
    for (const state of ['background', 'active'] as const) listeners.forEach((l) => l(state));
  });
}

beforeEach(async () => {
  mockPush.mockClear();
  mockBack.mockClear();
  mockStored.mockClear();
  mockUpdate.mockReset().mockResolvedValue(undefined);
  mockPath = '/today';
  mockBusy = false;
  mockProfile = PROFILE;
  resetPendingFlags({});
  listeners = [];
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
    listeners.push(listener as (state: AppStateStatus) => void);
    return { remove: () => undefined } as ReturnType<typeof AppState.addEventListener>;
  });
  jest.useFakeTimers();
  jest.setSystemTime(new Date('2026-10-27T09:00:00.000Z'));
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('useHeartRatePrompt', () => {
  test('asks once, with Hoy mounted twice too, and never again even if it was closed without answering', async () => {
    await mount();
    await mount();
    await enter();
    await wait(2300);
    expect(mockPush).not.toHaveBeenCalled();
    await wait();
    expect(mockPush.mock.calls).toEqual([['/heart-rate']]);
    // What the screen does when it is seen.
    await act(async () => setPendingFlags({ heartAsked: ['me'] }));
    await enter();
    await wait();
    expect(mockPush).toHaveBeenCalledTimes(1);
  });

  test('waits for the next entry when something else has opened in this one', async () => {
    const view = await mount();
    await enter();
    mockPath = '/morning';
    await view.rerender(undefined);
    mockPath = '/today';
    await view.rerender(undefined);
    await wait();
    expect(mockPush).not.toHaveBeenCalled();
    await enter();
    await wait();
    expect(mockPush).toHaveBeenCalledTimes(1);
  });

  test('nor in an entry in which a sheet of Hoy has been open, not even once it is closed', async () => {
    const view = await mount();
    await enter();
    mockBusy = true;
    await view.rerender(undefined);
    mockBusy = false;
    await view.rerender(undefined);
    await wait();
    expect(mockPush).not.toHaveBeenCalled();
    await enter();
    await wait();
    expect(mockPush).toHaveBeenCalledTimes(1);
  });

  test.each([
    ['yes already said', { shareHeartRate: true }],
    ['no already said', { shareHeartRate: false }],
    ['a calendar that never carries it', { visibility: 'summary' }],
    ['«Sobre ti» still unanswered', { athleteContext: null }],
    ['just signed up', { onboardedAt: '2026-10-27T08:58:00.000Z' }],
  ])('does not ask: %s', async (_name, patch) => {
    mockProfile = { ...PROFILE, ...patch };
    await mount();
    await enter();
    await wait();
    expect(mockPush).not.toHaveBeenCalled();
  });

  test('nor on a Monday, nor before knowing whether the morning ritual opens', async () => {
    await mount('2026-10-26');
    await mount(TUESDAY, false);
    await enter();
    await wait();
    expect(mockPush).not.toHaveBeenCalled();
  });
});

describe('/heart-rate', () => {
  beforeEach(() => {
    jest.useRealTimers();
  });
  const open = () =>
    render(
      <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, bottom: 34, left: 0, right: 0 } }}>
        <HeartRateScreen />
      </SafeAreaProvider>,
    );

  test.each([
    ['Sí', true],
    ['No', false],
  ])('«%s» is saved and closes', async (name, shareHeartRate) => {
    await open();
    expect(screen.getByText(/también de los que ya has hecho/)).toBeTruthy();
    await waitFor(() => expect(mockStored).toHaveBeenCalledWith(expect.anything(), { heartAsked: ['me'] }));
    expect(mockUpdate).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name }));
    await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
    expect(mockUpdate.mock.calls).toEqual([[{ shareHeartRate }]]);
  });

  test('an answer that could not be saved says so and stays open', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    mockUpdate.mockRejectedValue(new Error('Sin conexión'));
    await open();
    await fireEvent.press(screen.getByRole('button', { name: 'Sí' }));
    expect(await screen.findByText('Sin conexión')).toBeTruthy();
    expect(mockBack).not.toHaveBeenCalled();
  });
});
