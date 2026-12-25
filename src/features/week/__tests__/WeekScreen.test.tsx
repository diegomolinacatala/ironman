import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { ActionSheetIOS } from 'react-native';

import WeekScreen from '@/app/(tabs)/week';
import { makeJoint } from '@/domain/__tests__/fixtures';
import { addDays, startOfWeek, todayISO } from '@/domain/dates';
import type { WeekSummary } from '@/domain/load';
import { resetDisclosureState } from '@/ui/disclosureState';
import { ME, makeEvent, makeWorkout } from '@/features/workouts/__tests__/fixtures';

import type { WeekData } from '../useWeekData';

const mockRouter = { push: jest.fn(), setParams: jest.fn(), back: jest.fn(), replace: jest.fn() };
const mockPlan = jest.fn(async (_weekStart: string, _data: WeekData) => undefined);
let mockData: WeekData;

// Everything in sight: the phases of whoever has just signed up have their own test (guide/stage).
jest.mock('@/features/guide/stage', () => ({ useInSight: () => () => true, useNewcomer: () => false }));
jest.mock('expo-router', () => ({
  get router() {
    return mockRouter;
  },
  useLocalSearchParams: () => ({}),
}));
jest.mock(
  'react-native-safe-area-context',
  () => (jest.requireActual('react-native-safe-area-context/jest/mock') as { default: object }).default,
);
jest.mock('../useWeekData', () => ({ useWeekData: () => mockData }));
jest.mock('../usePlanWeek', () => ({ usePlanWeek: () => ({ plan: mockPlan, busy: false }) }));
jest.mock('@/features/workouts/useAthleteTargets', () => ({ useAthleteTargets: () => ({ thresholds: null }) }));
jest.mock('@/features/workouts/useWorkoutActions', () => ({
  useWorkoutActions: () => ({ busy: false, moveToTomorrow: jest.fn(), duplicate: jest.fn(), remove: jest.fn(), invite: jest.fn() }),
}));

const emptySummary: WeekSummary = {
  plannedMin: 0,
  completedMin: 0,
  plannedTss: 0,
  completedTss: 0,
  sessions: 0,
  completedSessions: 0,
  compliancePct: null,
  bySport: {},
};

function data(overrides: Partial<WeekData> = {}): WeekData {
  return {
    today: todayISO(),
    myId: ME,
    workouts: [],
    lifeEvents: [],
    busyBlocks: [],
    jointSessions: [],
    races: [],
    profile: null,
    summary: emptySummary,
    phase: null,
    weekPlan: null,
    targetHours: null,
    recentMinutes: [],
    fitnessMinutes: [],
    history: [],
    isLoading: false,
    error: null,
    isRefreshing: false,
    refresh: async () => undefined,
    ...overrides,
  };
}

// First render pulls in the whole screen tree (cold transform on CI/Windows).
jest.setTimeout(30000);

beforeEach(() => {
  jest.clearAllMocks();
  resetDisclosureState();
});

describe('Plan › Semana', () => {
  test('an empty week is one line and «Planificar»', async () => {
    mockData = data();
    await render(<WeekScreen />);
    expect(screen.getByText('Nada planificado')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Planificar' }));
    expect(mockPlan).toHaveBeenCalledWith(startOfWeek(todayISO()), mockData);
  });

  test('a week with only an imprevisto and a declined quedada still offers «Planificar»', async () => {
    const today = todayISO();
    const e = makeEvent({ id: 'e-only', startDate: today, endDate: today, title: 'Pádel con el curro' });
    const declined = makeJoint({
      id: 'declined',
      date: today,
      participants: [{ userId: ME, displayName: 'Diego', avatarUrl: null, status: 'declined', workoutId: null }],
    });
    mockData = data({ lifeEvents: [e], jointSessions: [declined] });
    await render(<WeekScreen />);
    expect(screen.getByText('Nada planificado')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Planificar' })).toBeTruthy();
    expect(screen.queryByText(/Quedada:/)).toBeNull();
  });

  test('the agenda lists sessions and imprevistos on their day', async () => {
    const today = todayISO();
    const w = makeWorkout({ id: 'w-today', date: today, title: 'Bici Z2', sport: 'bike', durationMin: 90 });
    const e = makeEvent({ id: 'e-today', startDate: today, endDate: today, title: 'Pádel con el curro' });
    mockData = data({
      workouts: [w],
      lifeEvents: [e],
      summary: { ...emptySummary, plannedMin: 90, sessions: 1, bySport: { bike: { plannedMin: 90, completedMin: 0, count: 1 } } },
    });
    await render(<WeekScreen />);
    expect(screen.queryByTestId('week-calendar')).toBeNull();
    expect(screen.getByTestId('day-today', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByText(/Bici Z2/)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: /Pádel con el curro/ }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/event/edit?id=e-today&date=${today}`);
  });

  test('the «+» menu adds a session, an imprevisto, plans the week or imports a plan', async () => {
    const today = todayISO();
    mockData = data({ workouts: [makeWorkout({ id: 'w-1', date: today })], summary: { ...emptySummary, sessions: 1 } });
    await render(<WeekScreen />);
    let pick = 'Entreno';
    const sheet = jest.spyOn(ActionSheetIOS, 'showActionSheetWithOptions').mockImplementation((options, callback) => {
      callback((options.options as string[]).indexOf(pick));
    });
    await fireEvent.press(screen.getByRole('button', { name: 'Añadir' }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/workout/edit?date=${today}`);
    pick = 'Imprevisto';
    await fireEvent.press(screen.getByRole('button', { name: 'Añadir' }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/event/edit?date=${today}`);
    pick = 'Importar plan';
    await fireEvent.press(screen.getByRole('button', { name: 'Añadir' }));
    expect(mockRouter.push).toHaveBeenCalledWith('/plan-import');
    pick = 'Planificar semana';
    await fireEvent.press(screen.getByRole('button', { name: 'Añadir' }));
    expect(mockPlan).toHaveBeenCalledTimes(1);
    sheet.mockRestore();
  });

  test('the header icon swaps the agenda for the hour grid and back', async () => {
    const today = todayISO();
    mockData = data({ workouts: [makeWorkout({ id: 'w-1', date: today, startTime: '08:00' })], summary: { ...emptySummary, sessions: 1 } });
    await render(<WeekScreen />);
    await fireEvent.press(screen.getByRole('button', { name: 'Ver calendario por horas' }));
    expect(screen.getByTestId('week-calendar')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Ver agenda' }));
    expect(screen.queryByTestId('week-calendar')).toBeNull();
  });

  test('week arrows update the ?week param', async () => {
    mockData = data();
    await render(<WeekScreen />);
    await fireEvent.press(screen.getByRole('button', { name: 'Semana siguiente' }));
    expect(mockRouter.setParams).toHaveBeenCalledWith({ week: addDays(startOfWeek(todayISO()), 7) });
  });

  test('the segmented control switches to Temporada', async () => {
    mockData = data();
    await render(<WeekScreen />);
    await fireEvent.press(screen.getByRole('tab', { name: 'Temporada' }));
    expect(mockRouter.setParams).toHaveBeenCalledWith({ view: 'general' });
  });
});
