import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { LEGS_WORDS, SLEEP_WORDS } from '../CheckinBody';

import CheckinScreen from '@/app/checkin';
import { MISSING_ILLNESS_ERROR } from '@/features/checkin/CheckinEditor';
import { addDays } from '@/domain/dates';
import type { Readiness } from '@/domain/readiness';
import type { CheckinDraft, DailyCheckin, DailyMetrics, Workout } from '@/domain/types';
import { makeWorkout } from '@/features/coach/__tests__/fixtures';

const mockRouter = { push: jest.fn(), back: jest.fn(), replace: jest.fn(), canGoBack: jest.fn(() => true) };
const mockUpsert = jest.fn(async (draft: CheckinDraft): Promise<DailyCheckin> => ({ ...draft, userId: 'me' }));
const mockAdjust = jest.fn(async (_readiness: Readiness) => undefined);
const SERIES: Workout = makeWorkout({ id: 'series', date: '2026-10-25', title: "Series 3×8'", intensity: 'threshold', durationMin: 55 });
let mockMetrics: DailyMetrics[] = [];
let mockMetricsLoading = false;
let mockWorkouts: Workout[] = [SERIES];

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
jest.mock('@/data/queries', () => ({
  useCheckins: () => ({ data: [], isLoading: false, error: null, refetch: jest.fn() }),
  useMetrics: () => ({ data: mockMetricsLoading ? undefined : mockMetrics, isLoading: mockMetricsLoading, error: null }),
  useUpsertCheckin: () => ({ mutateAsync: mockUpsert, isPending: false }),
  useWorkouts: () => ({ data: mockWorkouts, isLoading: false }),
  useProfile: () => ({ data: { thresholds: { lthr: 170 } } }),
  useRaces: () => ({ data: [] }),
}));
// The written report has its own tests (briefing); here it only has to stay out of the way.
jest.mock('@/features/briefing/useBriefingController', () => ({
  useBriefingController: () => ({ state: 'ready', briefing: null, generate: async () => null }),
}));
jest.mock('../useAdjustToday', () => ({ useAdjustToday: () => ({ run: mockAdjust, busy: false, message: null }) }));

jest.setTimeout(30000);

beforeEach(() => {
  jest.clearAllMocks();
  mockMetrics = [];
  mockMetricsLoading = false;
  mockWorkouts = [SERIES];
});

function metricsToday(overrides: Partial<DailyMetrics>): DailyMetrics {
  return {
    userId: 'me',
    date: '2026-10-25',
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

const SLEEP = SLEEP_WORDS;
const LEGS = LEGS_WORDS;

/** Answers the sleep and legs scales; the habit chips default to "no". */
async function answerScales(sleep: number, legs: number) {
  await fireEvent.press(screen.getByRole('radio', { name: SLEEP[sleep - 1] }));
  await fireEvent.press(screen.getByRole('radio', { name: LEGS[legs - 1] }));
}

async function answerAll(values: { sleep: number; fatigue: number; soreness: number; stress: number; motivation: number }) {
  const { sleep, fatigue, soreness, stress, motivation } = values;
  await answerScales(sleep, fatigue);
  await fireEvent.press(screen.getByText('Más detalle'));
  await fireEvent.press(screen.getByLabelText(`Agujetas: ${soreness} de 5`));
  await fireEvent.press(screen.getByLabelText(`Estrés: ${stress} de 5`));
  await fireEvent.press(screen.getByLabelText(`Motivación: ${motivation} de 5`));
}


describe('check-in', () => {
  test('saves with unanswered habits counted as no, and the scales stay optional', async () => {
    await render(<CheckinScreen />);
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(mockUpsert).toHaveBeenCalledTimes(1));
    expect(mockUpsert.mock.calls[0]?.[0]).toMatchObject({
      habits: { alcohol: false, late_meal: false, screens_in_bed: false, hydration: false, niggle: false },
      fatigue: null,
      sleepQuality: null,
    });
    expect(await screen.findByTestId('checkin-result')).toBeTruthy();
  });

  test('a chosen habit is saved as yes', async () => {
    await render(<CheckinScreen />);
    await fireEvent.press(screen.getByText('Alcohol'));
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(mockUpsert).toHaveBeenCalledTimes(1));
    expect(mockUpsert.mock.calls[0]?.[0]).toMatchObject({ habits: expect.objectContaining({ alcohol: true }) });
  });

  test('"Cambiar hábitos" opens the journal settings', async () => {
    await render(<CheckinScreen />);
    await fireEvent.press(screen.getByRole('button', { name: 'Cambiar hábitos' }));
    expect(mockRouter.push).toHaveBeenCalledWith('/settings/journal');
  });

  test('waits for the watch metrics before showing the form', async () => {
    mockMetricsLoading = true;
    await render(<CheckinScreen />);
    expect(screen.queryByRole('button', { name: 'Guardar' })).toBeNull();
    expect(screen.getByLabelText('Cargando')).toBeTruthy();
  });

  test('saves and shows the resulting readiness', async () => {
    await render(<CheckinScreen />);
    await answerAll({ sleep: 4, fatigue: 2, soreness: 2, stress: 2, motivation: 4 });
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(mockUpsert).toHaveBeenCalledTimes(1));
    expect(mockUpsert.mock.calls[0]?.[0]).toMatchObject({ date: '2026-10-25', sleepQuality: 4, fatigue: 2, sleepHours: 7.5 });
    expect(await screen.findByTestId('checkin-result')).toBeTruthy();
  });

  test('a very bad day suggests adjusting today', async () => {
    await render(<CheckinScreen />);
    await answerAll({ sleep: 1, fatigue: 5, soreness: 5, stress: 5, motivation: 1 });
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar' }));
    const adjust = await screen.findByRole('button', { name: 'Ajustar hoy' });
    await fireEvent.press(adjust);
    expect(mockAdjust).toHaveBeenCalledTimes(1);
  });
});

describe('illness question', () => {
  /** 20 steady nights before 2026-10-25 and last night with breathing and pulse up. */
  function highNight(): DailyMetrics[] {
    const steady = Array.from({ length: 20 }, (_, i) => metricsToday({ date: addDays('2026-10-25', -(i + 1)), sleepRespiration: 14.5, sleepAvgHr: 52 }));
    return [...steady, metricsToday({ sleepRespiration: 16, sleepAvgHr: 59 })];
  }

  test('no signal last night: no extra question', async () => {
    await render(<CheckinScreen />);
    expect(screen.queryByText(/¿Cómo te encuentras\?/)).toBeNull();
  });

  test('asks first when breathing and pulse were up, and needs an answer', async () => {
    mockMetrics = highNight();
    await render(<CheckinScreen />);
    expect(screen.getByText('Tu respiración y tu pulso de esta noche están más altos de lo normal. ¿Cómo te encuentras?')).toBeTruthy();
    await answerAll({ sleep: 4, fatigue: 2, soreness: 2, stress: 2, motivation: 4 });
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText(MISSING_ILLNESS_ERROR)).toBeTruthy();
    expect(mockUpsert).not.toHaveBeenCalled();
  });

  test('symptoms: saved with the check-in, the day turns red and offers to adjust the hard session', async () => {
    mockMetrics = highNight();
    await render(<CheckinScreen />);
    await fireEvent.press(screen.getByText('Noto algo: garganta, mocos o cansancio raro'));
    await answerAll({ sleep: 4, fatigue: 2, soreness: 2, stress: 2, motivation: 4 });
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(mockUpsert).toHaveBeenCalledTimes(1));
    expect(mockUpsert.mock.calls[0]?.[0]).toMatchObject({ illnessAnswer: 'symptoms' });
    expect(await screen.findByText('Puede que estés empezando a ponerte malo: hoy mejor suave y vigila cómo evoluciona.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Ajustar hoy' }));
    expect(mockAdjust).toHaveBeenCalledWith(expect.objectContaining({ level: 'red' }));
  });

  test('alcohol or a late dinner explains it: no alarm, the plan stays', async () => {
    mockMetrics = highNight();
    await render(<CheckinScreen />);
    await fireEvent.press(screen.getByText('Bebí alcohol o cené tarde'));
    await answerAll({ sleep: 4, fatigue: 2, soreness: 2, stress: 2, motivation: 4 });
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByTestId('checkin-result')).toBeTruthy();
    expect(screen.queryByText(/ponerte malo/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Ajustar hoy' })).toBeNull();
  });
});

describe('check-in result: today', () => {
  test("a red day names today's session and offers \"Ajustar hoy\"", async () => {
    await render(<CheckinScreen />);
    await answerAll({ sleep: 1, fatigue: 5, soreness: 5, stress: 5, motivation: 1 });
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText("Series 3×8'")).toBeTruthy();
    expect(screen.getByText('Hoy no toca hacerla así: tu cuerpo pide recuperar.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Ajustar hoy' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Empezar el día' })).toBeTruthy();
  });

  test('an amber day also offers "Ajustar hoy" with the easier version', async () => {
    mockMetrics = [metricsToday({ sleepHours: 5.5 })];
    await render(<CheckinScreen />);
    await answerAll({ sleep: 3, fatigue: 4, soreness: 2, stress: 2, motivation: 3 });
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Ajustar hoy' }));
    expect(mockAdjust).toHaveBeenCalledWith(expect.objectContaining({ level: 'amber' }));
  });

  test('a green day says go ahead and closes with "Empezar el día"', async () => {
    await render(<CheckinScreen />);
    await answerAll({ sleep: 4, fatigue: 2, soreness: 2, stress: 2, motivation: 4 });
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('Adelante: hazla tal como está planteada.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Ajustar hoy' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Empezar el día' }));
    expect(mockRouter.back).toHaveBeenCalled();
  });

  test('with nothing left today a red day has nothing to adjust', async () => {
    mockWorkouts = [{ ...SERIES, status: 'completed' }];
    await render(<CheckinScreen />);
    await answerAll({ sleep: 1, fatigue: 5, soreness: 5, stress: 5, motivation: 1 });
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('Hoy no tienes ningún entreno pendiente: aprovecha para recuperar.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Ajustar hoy' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Empezar el día' })).toBeTruthy();
  });
});
