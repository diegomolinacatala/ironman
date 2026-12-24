import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { todayISO } from '@/domain/dates';
import type { Workout } from '@/domain/types';
import { makeWorkout } from '@/features/workouts/__tests__/fixtures';

import { ONBOARDING_STEPS } from '../onboardingModel';
import { PlanStep, SLOW_PLAN_MS } from '../steps/PlanStep';
import type { PlanGeneration } from '../usePlanGeneration';

let mockGeneration: PlanGeneration;
let mockWorkouts: Workout[] = [];

jest.mock(
  'react-native-safe-area-context',
  () => (jest.requireActual('react-native-safe-area-context/jest/mock') as { default: object }).default,
);
jest.mock('../usePlanGeneration', () => ({ usePlanGeneration: () => mockGeneration }));
jest.mock('@/data/queries', () => ({
  useWorkouts: () => ({ data: mockWorkouts, isLoading: false, error: null, refetch: jest.fn(async () => undefined) }),
}));

jest.setTimeout(30000);

const PLAN_STEP = ONBOARDING_STEPS.find((s) => s.id === 'plan') ?? ONBOARDING_STEPS[ONBOARDING_STEPS.length - 1]!;
const NAV = { step: PLAN_STEP, index: ONBOARDING_STEPS.length - 1, total: ONBOARDING_STEPS.length, next: jest.fn() };
const onFinish = jest.fn(async () => undefined);

function generation(overrides: Partial<PlanGeneration> = {}): PlanGeneration {
  return { phase: 'done', steps: [], summary: ['4 sesiones en los próximos días · 4 h 30 min en total'], error: null, retry: jest.fn(), ...overrides };
}

async function renderStep() {
  await render(<PlanStep nav={NAV} plannedWeeks={[]} onWeekPlanned={jest.fn()} onFinish={onFinish} />);
}

beforeEach(() => {
  jest.clearAllMocks();
  mockGeneration = generation();
  mockWorkouts = [];
});

describe('PlanStep', () => {
  test('while the plan is prepared it shows the work in progress and no finish button', async () => {
    mockGeneration = generation({
      phase: 'working',
      summary: [],
      steps: [
        { label: 'Tus datos, guardados', state: 'done' },
        { label: 'Planificar esta semana', state: 'active' },
        { label: 'Planificar la semana que viene', state: 'pending' },
      ],
    });
    await renderStep();
    expect(screen.getByRole('progressbar', { name: 'Preparando tu plan' })).toBeTruthy();
    expect(screen.getByText(/^Quedan unos \d+ s$/)).toBeTruthy();
    expect(screen.getByLabelText('Tus datos, guardados: hecho')).toBeTruthy();
    expect(screen.getByLabelText('Planificar esta semana: en marcha')).toBeTruthy();
    expect(screen.getByLabelText('Planificar la semana que viene: pendiente')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Empezar' })).toBeNull();
  });

  test('a slow plan never traps the athlete: after a while they can go in (App Review 2.1a)', async () => {
    jest.useFakeTimers();
    try {
      mockGeneration = generation({ phase: 'working', summary: [] });
      await renderStep();
      expect(screen.queryByRole('button', { name: 'Entrar mientras se prepara' })).toBeNull();
      await act(async () => {
        jest.advanceTimersByTime(SLOW_PLAN_MS);
      });
      await fireEvent.press(screen.getByRole('button', { name: 'Entrar mientras se prepara' }));
      expect(onFinish).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });

  test('sessions appear as rows while the plan is made', async () => {
    mockGeneration = generation({ phase: 'working', summary: [] });
    mockWorkouts = [makeWorkout({ id: 'w1', date: todayISO(), title: 'Rodaje suave' })];
    await renderStep();
    expect(screen.getByText('Rodaje suave')).toBeTruthy();
  });

  test('if the plan fails it offers to retry or to start without a plan', async () => {
    const retry = jest.fn();
    mockGeneration = generation({ phase: 'error', summary: [], error: 'Sin conexión.', retry });
    await renderStep();
    expect(screen.getByText(/^Sin conexión\./)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Reintentar' }));
    expect(retry).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByRole('button', { name: 'Empezar sin plan' }));
    expect(onFinish).toHaveBeenCalledTimes(1);
  });

  test('once ready the week is listed and «Empezar» goes to Hoy', async () => {
    mockWorkouts = [makeWorkout({ id: 'w1', date: todayISO(), title: 'Rodaje suave' })];
    await renderStep();
    expect(screen.getByText('Rodaje suave')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Empezar' }));
    expect(onFinish).toHaveBeenCalledTimes(1);
  });

  test('with no sessions to show it falls back to the plan summary', async () => {
    await renderStep();
    expect(screen.getByText(/4 sesiones en los próximos días/)).toBeTruthy();
  });
});
