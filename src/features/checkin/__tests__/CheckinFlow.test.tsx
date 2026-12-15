/**
 * Check-in against the real query hooks and a fake repository, so a save
 * triggers the same refetch as in the app (the mocked-hooks suite cannot).
 */
import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { LEGS_WORDS, SLEEP_WORDS } from '../CheckinBody';

import CheckinScreen from '@/app/checkin';
import { AuthContext, RepositoryContext } from '@/data/context';
import { getOfflineItems, resetOfflineQueueForTests } from '@/data/offline/offlineQueue';
import { RepositoryError, type Repository } from '@/data/repository';
import { OFFLINE_NOTICE_TEXT } from '@/features/offline/OfflineNotice';
import type { CheckinDraft, DailyCheckin, DailyMetrics, DateRange, Workout } from '@/domain/types';
import { makeWorkout } from '@/features/coach/__tests__/fixtures';

const DATE = '2026-10-25';
const SERIES: Workout = makeWorkout({ id: 'series', date: DATE, title: "Series 3×8'", intensity: 'threshold', durationMin: 55 });
const mockRouter = { push: jest.fn(), back: jest.fn(), replace: jest.fn(), canGoBack: jest.fn(() => true) };
const mockAdjust = jest.fn(async () => undefined);

jest.mock('expo-router', () => ({
  get router() {
    return mockRouter;
  },
  Stack: { Screen: () => null },
  useLocalSearchParams: () => ({ date: '2026-10-25' }),
}));
jest.mock(
  'react-native-safe-area-context',
  () => (jest.requireActual('react-native-safe-area-context/jest/mock') as { default: object }).default,
);
// The written report has its own tests (briefing); here it only has to stay out of the way.
jest.mock('@/features/briefing/useBriefingController', () => ({
  useBriefingController: () => ({ state: 'ready', briefing: null, generate: async () => null }),
}));
jest.mock('../useAdjustToday', () => ({ useAdjustToday: () => ({ run: mockAdjust, busy: false, message: null }) }));

jest.setTimeout(30000);

function metricsRow(overrides: Partial<DailyMetrics> = {}): DailyMetrics {
  return {
    userId: 'me',
    date: DATE,
    source: 'garmin',
    hrvMs: null,
    restingHr: null,
    sleepHours: null,
    sleepScore: null,
    bodyBattery: null,
    trainingReadiness: null,
    vo2max: null,
    steps: null,
    stressAvg: null,
    trainingStatus: null,
    ...overrides,
  };
}

function makeRepo(opts: { metrics?: DailyMetrics[]; metricsDelayMs?: number; workouts?: Workout[] } = {}) {
  let stored: DailyCheckin[] = [];
  return {
    mode: 'demo',
    auth: {},
    // Today's session, its targets' inputs (no thresholds → zone + RPE) and the target race.
    listWorkouts: jest.fn(async (_range: DateRange) => opts.workouts ?? [SERIES]),
    getMyProfile: jest.fn(async () => null),
    listRaces: jest.fn(async () => []),
    listCheckins: jest.fn(async () => stored),
    upsertCheckin: jest.fn(async (draft: CheckinDraft): Promise<DailyCheckin> => {
      const saved: DailyCheckin = { ...draft, userId: 'me' };
      stored = [saved];
      return saved;
    }),
    listMetrics: jest.fn(
      () => new Promise<DailyMetrics[]>((resolve) => setTimeout(() => resolve(opts.metrics ?? []), opts.metricsDelayMs ?? 0)),
    ),
    subscribe: jest.fn(() => () => undefined),
  };
}

let repo = makeRepo();

function Providers({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { gcTime: Infinity } } });
  return (
    <RepositoryContext.Provider value={repo as unknown as Repository}>
      <AuthContext.Provider value={{ session: { userId: 'me', email: null }, isLoading: false }}>
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      </AuthContext.Provider>
    </RepositoryContext.Provider>
  );
}

const SLEEP = SLEEP_WORDS;
const LEGS = LEGS_WORDS;

/** Answers the sleep and legs scales; the habit chips default to "no". */
async function answerScales(sleep: number, legs: number) {
  await fireEvent.press(screen.getByRole('radio', { name: SLEEP[sleep - 1] }));
  await fireEvent.press(screen.getByRole('radio', { name: LEGS[legs - 1] }));
}

async function answerAll(values: [number, number, number, number, number]) {
  const [sleep, fatigue, soreness, stress, motivation] = values;
  await answerScales(sleep, fatigue);
  await fireEvent.press(screen.getByText('Más detalle'));
  await fireEvent.press(screen.getByLabelText(`Agujetas: ${soreness} de 5`));
  await fireEvent.press(screen.getByLabelText(`Estrés: ${stress} de 5`));
  await fireEvent.press(screen.getByLabelText(`Motivación: ${motivation} de 5`));
}

beforeEach(async () => {
  jest.clearAllMocks();
  resetOfflineQueueForTests();
  await AsyncStorage.clear();
  repo = makeRepo();
});

describe('first check-in of the day', () => {
  test('keeps the readiness result after the save refetches the day', async () => {
    await render(<CheckinScreen />, { wrapper: Providers });
    await screen.findByRole('button', { name: 'Guardar' });
    await answerAll([4, 2, 2, 2, 4]);
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByTestId('checkin-result')).toBeTruthy();
    // The refetch returned the saved row (new → edit) and the editor was not remounted.
    expect(repo.listCheckins.mock.calls.length).toBeGreaterThan(1);
    expect(screen.queryByRole('button', { name: 'Guardar' })).toBeNull();
  });

  test('a red day offers "Ajustar hoy" on the first save', async () => {
    await render(<CheckinScreen />, { wrapper: Providers });
    await screen.findByRole('button', { name: 'Guardar' });
    // Today's week is loaded while you answer, so the result names the session at once.
    await waitFor(() => expect(repo.listWorkouts).toHaveBeenCalledWith({ from: '2026-10-19', to: '2026-10-25' }));
    await answerAll([1, 5, 5, 5, 1]);
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Ajustar hoy' }));
    expect(mockAdjust).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Series 3×8'")).toBeTruthy();
  });

  test('a red day with nothing left today has nothing to adjust', async () => {
    repo = makeRepo({ workouts: [] });
    await render(<CheckinScreen />, { wrapper: Providers });
    await screen.findByRole('button', { name: 'Guardar' });
    await waitFor(() => expect(repo.listWorkouts).toHaveBeenCalled());
    await answerAll([1, 5, 5, 5, 1]);
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('Hoy no tienes ningún entreno pendiente: aprovecha para recuperar.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Ajustar hoy' })).toBeNull();
  });

  test('uses the watch sleep hours even when metrics arrive after the check-ins', async () => {
    repo = makeRepo({ metrics: [metricsRow({ sleepHours: 5.5 })], metricsDelayMs: 150 });
    await render(<CheckinScreen />, { wrapper: Providers });
    await screen.findByRole('button', { name: 'Guardar' });
    expect(screen.queryByText('7,5 h')).toBeNull();
    await answerAll([3, 3, 3, 3, 3]);
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(repo.upsertCheckin).toHaveBeenCalledTimes(1));
    expect(repo.upsertCheckin.mock.calls[0]?.[0]).toMatchObject({ date: DATE, sleepHours: 5.5 });
  });

  test('a failed refetch after saving does not replace the result with an error', async () => {
    await render(<CheckinScreen />, { wrapper: Providers });
    await screen.findByRole('button', { name: 'Guardar' });
    repo.listCheckins.mockRejectedValue(new Error('Sin conexión'));
    await answerAll([4, 2, 2, 2, 4]);
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByTestId('checkin-result')).toBeTruthy();
    expect(screen.queryByText('Sin conexión')).toBeNull();
  });

  test('a failed save is shown above the button', async () => {
    repo.upsertCheckin.mockRejectedValueOnce(new Error('Sin conexión'));
    await render(<CheckinScreen />, { wrapper: Providers });
    await screen.findByRole('button', { name: 'Guardar' });
    await answerAll([4, 2, 2, 2, 4]);
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar' }));
    expect(await within(screen.getByTestId('form-footer')).findByText('Sin conexión')).toBeTruthy();
  });

  test('without connection the check-in is kept on the phone: same result, plus a calm notice', async () => {
    repo.upsertCheckin.mockRejectedValue(new RepositoryError('network', 'Sin conexión. Revisa tu internet e inténtalo de nuevo.'));
    await render(<CheckinScreen />, { wrapper: Providers });
    await screen.findByRole('button', { name: 'Guardar' });
    await answerAll([4, 2, 2, 2, 4]);
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByTestId('checkin-result')).toBeTruthy();
    expect(screen.getByText(OFFLINE_NOTICE_TEXT)).toBeTruthy();
    expect(screen.queryByText(/Revisa tu internet/)).toBeNull();
    expect(getOfflineItems('me').map((item) => item.key)).toEqual([`checkin:${DATE}`]);
  });
});
