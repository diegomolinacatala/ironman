import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';

import RacesScreen from '@/app/races/index';
import { addDays, todayISO } from '@/domain/dates';
import { GLOSSARY } from '@/domain/glossary';
import type { Race, Thresholds, Workout } from '@/domain/types';

import { RACE_PLAN_HIGHLIGHT_DAYS, nextARace, racePlanView, ridePoints } from '../racePlanModel';

const mockRouter = { push: jest.fn(), back: jest.fn(), replace: jest.fn(), dismissTo: jest.fn(), navigate: jest.fn() };
let mockRaces: Race[] = [];
let mockThresholds: Thresholds = {};
let mockWorkouts: Workout[] = [];

jest.mock('expo-router', () => ({
  get router() {
    return mockRouter;
  },
}));
jest.mock(
  'react-native-safe-area-context',
  () => (jest.requireActual('react-native-safe-area-context/jest/mock') as { default: object }).default,
);
jest.mock('@/data/queries', () => ({
  useRaces: () => ({ data: mockRaces, isLoading: false, error: null, refetch: jest.fn(), isRefetching: false }),
  useProfile: () => ({ data: { thresholds: mockThresholds, level: 'intermediate', sports: ['run'], notificationPrefs: {} }, isLoading: false }),
  useWorkouts: () => ({ data: mockWorkouts, isLoading: false }),
  useRaceEvents: () => ({ data: [], isLoading: false, error: null }),
}));

jest.setTimeout(30000);

const FULL: Thresholds = { ftpW: 250, runThresholdPaceSecPerKm: 270, swimCssSecPer100m: 105, lthr: 170, maxHr: 190 };

function race(id: string, daysAhead: number, patch: Partial<Race> = {}): Race {
  return {
    id,
    userId: 'me',
    name: `Carrera ${id}`,
    date: addDays(todayISO(), daysAhead),
    distance: 'half',
    priority: 'A',
    location: null,
    goal: null,
    notes: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    ...patch,
  };
}

function ride(id: string, daysAgo: number, completed: Workout['completed'], sport: Workout['sport'] = 'bike'): Workout {
  return {
    id,
    userId: 'me',
    date: addDays(todayISO(), -daysAgo),
    startTime: null,
    sport,
    title: 'Rodaje',
    description: null,
    durationMin: 90,
    distanceM: null,
    intensity: 'endurance',
    tss: null,
    steps: [],
    status: completed ? 'completed' : 'planned',
    completed,
    source: 'garmin',
    isKey: false,
    jointSessionId: null,
    externalId: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockRaces = [];
  mockThresholds = FULL;
  mockWorkouts = [];
});

describe('racePlanModel', () => {
  const today = '2026-11-26';

  test('picks the next A race, never a B race or a past one', () => {
    const races = [
      race('b', 5, { priority: 'B', date: '2026-12-01' }),
      race('late', 90, { date: '2027-02-24' }),
      race('past', -3, { date: '2026-11-23' }),
      race('soon', 30, { date: '2026-12-26' }),
    ];
    expect(nextARace(races, today)?.id).toBe('soon');
    expect(nextARace([race('b', 5, { priority: 'B' })], today)).toBeNull();
  });

  test('highlights the plan from three weeks before, with a countdown tag', () => {
    const at = (date: string) => racePlanView({ races: [race('a', 0, { date })], today, thresholds: FULL });
    expect(RACE_PLAN_HIGHLIGHT_DAYS).toBe(21);
    expect(at('2026-12-18')?.highlighted).toBe(false);
    expect(at('2026-12-17')).toMatchObject({ highlighted: true, badge: 'En 21 días', daysToRace: 21 });
    expect(at('2026-11-27')?.badge).toBe('Mañana');
    expect(at('2026-11-26')?.badge).toBe('Hoy');
  });

  test('no plan for a race of unknown legs', () => {
    expect(racePlanView({ races: [race('x', 40, { distance: 'other' })], today })).toBeNull();
  });

  test('carries the prediction and times the fueling with its leg minutes', () => {
    const view = racePlanView({ races: [race('a', 0, { date: '2027-03-01' })], today, thresholds: FULL });
    expect(view?.prediction?.ok).toBe(true);
    // Bike leg ≈ 164' (prediction) instead of the typical 170': 70 g/h → 191 g.
    expect(view?.plan.fuel.bike?.totalCarbsG).toBe(191);
  });

  test('turns completed rides with distance into prediction points', () => {
    const points = ridePoints([
      ride('r1', 3, { durationMin: 90, distanceM: 48_000, avgHr: 145 }),
      ride('r2', 5, { durationMin: 60, distanceM: 30_000 }),
      ride('r3', 6, { durationMin: 60 }),
      ride('p1', 2, null),
      ride('run', 4, { durationMin: 50, distanceM: 10_000, avgHr: 150 }, 'run'),
    ]);
    expect(points.map((p) => [p.durationMin, p.distanceM, p.avgHr])).toEqual([
      [90, 48_000, 145],
      [60, 30_000, null],
    ]);
  });
});

describe('Carreras', () => {
  test('the next race big, with days and predicted time, then the day plan as rows', async () => {
    mockRaces = [race('a', 60), race('b', 20, { priority: 'B' })];
    await render(<RacesScreen />);
    expect(screen.getByText('Carrera a')).toBeTruthy();
    expect(screen.getByText('60')).toBeTruthy();
    expect(screen.getByText('Previsión')).toBeTruthy();
    expect(screen.getByTestId('phase-current')).toBeTruthy();
    expect(screen.getByText('Día de carrera')).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Bici\. 90 km · 190–205 W/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Nutrición\. .*70 g\/h/ })).toBeTruthy();
    // The other race is a plain row.
    expect(screen.getByRole('button', { name: /^Carrera b/ })).toBeTruthy();
  });

  test('the «i» of Previsión explains it without opening the race, and the card still opens it', async () => {
    mockRaces = [race('a', 60)];
    await render(<RacesScreen />);
    await fireEvent.press(screen.getByRole('button', { name: `Información sobre ${GLOSSARY.prediction.title}` }));
    expect(await screen.findByText(GLOSSARY.prediction.text)).toBeTruthy();
    expect(mockRouter.push).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: /^Carrera a\. Faltan 60 días\. .*Previsión/, hidden: true }));
    expect(mockRouter.push).toHaveBeenCalledTimes(1);
  });

  test('a leg row opens its sensations and steps', async () => {
    mockRaces = [race('a', 12)];
    await render(<RacesScreen />);
    await fireEvent.press(screen.getByRole('button', { name: /^Natación\./ }));
    expect(await screen.findByText('Patada suave para despertar las piernas antes de la transición.')).toBeTruthy();
  });

  test('the food sheet explains its grams and its salt, and not the salt of a short race', async () => {
    const info = (term: 'carbsPerHour' | 'sodium') => screen.queryAllByRole('button', { name: `Información sobre ${GLOSSARY[term].title}` });
    mockRaces = [race('a', 12)];
    await render(<RacesScreen />);
    await fireEvent.press(screen.getByRole('button', { name: /^Nutrición\./ }));
    expect(await screen.findByText('En la bici · 70 g/h')).toBeTruthy();
    expect([info('carbsPerHour').length, info('sodium').length]).toEqual([1, 1]);
  });

  test('the sheet of a leg explains the word of its target: FTP, or RPE without thresholds', async () => {
    mockRaces = [race('a', 12)];
    const { unmount } = await render(<RacesScreen />);
    await fireEvent.press(screen.getByRole('button', { name: /^Bici\./ }));
    expect(await screen.findByRole('button', { name: 'Información sobre FTP' })).toBeTruthy();
    await unmount();
    mockThresholds = {};
    await render(<RacesScreen />);
    await fireEvent.press(screen.getByRole('button', { name: /^Bici\./ }));
    expect(await screen.findByRole('button', { name: 'Información sobre Esfuerzo (RPE)' })).toBeTruthy();
  });

  test('a short race drinks water: nothing to explain', async () => {
    mockRaces = [race('s', 12, { distance: 'run_5k' })];
    await render(<RacesScreen />);
    await fireEvent.press(screen.getByRole('button', { name: /^Nutrición\./ }));
    expect(await screen.findByText('Durante la carrera')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Información sobre (Hidratos|Sodio)/ })).toBeNull();
  });

  test('without thresholds: a link to add them', async () => {
    mockThresholds = {};
    mockRaces = [race('a', 10, { distance: 'olympic' })];
    await render(<RacesScreen />);
    await fireEvent.press(screen.getByRole('button', { name: /Añade tu FTP, tu ritmo umbral, tu CSS y tu FC umbral o máxima/ }));
    expect(mockRouter.push).toHaveBeenCalledWith('/settings/profile');
  });

  test('a marathon as A race gets a run-only plan', async () => {
    mockRaces = [race('m', 15, { distance: 'run_marathon' })];
    await render(<RacesScreen />);
    expect(screen.getByRole('button', { name: /^Carrera\. / })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Bici/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Transiciones/ })).toBeNull();
  });

  test('no A race: no day plan', async () => {
    mockRaces = [race('b', 20, { priority: 'B' })];
    await render(<RacesScreen />);
    expect(screen.queryByText('Día de carrera')).toBeNull();
  });
});
