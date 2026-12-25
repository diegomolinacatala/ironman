import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react-native';
import { AppState, type AppStateStatus } from 'react-native';

import MindsetScreen from '@/app/mindset';
import { addDays, todayISO } from '@/domain/dates';
import type { Race, Workout } from '@/domain/types';
import { resetPendingFlags, usePendingFlags } from '@/features/today/pendingFlags';
import { makeWorkout } from '@/features/workouts/__tests__/fixtures';

import { isImportantRace, MINDSET_STEPS, mindsetDue, preparationOf } from '../mindsetModel';
import { useMindsetPrompt } from '../useMindset';

const TODAY = todayISO();
const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => true };
let mockPath = '/today';
let mockRaces: Race[] = [];
let mockWorkouts: Workout[] = [];
let listeners: ((state: AppStateStatus) => void)[] = [];

jest.mock('expo-router', () => ({
  get router() {
    return mockRouter;
  },
  usePathname: () => mockPath,
  useLocalSearchParams: () => ({ race: 'r1' }),
}));
jest.mock('expo-keep-awake', () => ({ useKeepAwake: () => undefined }));
jest.mock(
  'react-native-safe-area-context',
  () => (jest.requireActual('react-native-safe-area-context/jest/mock') as { default: object }).default,
);
jest.mock('@/data/queries', () => ({
  useRaces: () => ({ data: mockRaces, isLoading: false }),
  useWorkouts: () => ({ data: mockWorkouts, isLoading: false }),
}));

const race = (patch: Partial<Race> = {}): Race => ({
  id: 'r1', userId: 'me', name: 'Triatlón de Valencia', date: addDays(TODAY, 1), distance: 'half', priority: 'A', location: null, goal: 'Bajar de 5 h 15', notes: null, createdAt: '', ...patch,
});
const session = (patch: Partial<Workout>): Workout => makeWorkout({ status: 'completed', completed: { durationMin: 60 }, date: addDays(TODAY, -10), ...patch });
const run = async (ms: number) => {
  for (let t = 0; t < ms; t += 1000) await act(async () => jest.advanceTimersByTime(1000));
};
/** Out to the background and back: a new entry. */
const enter = async () => {
  await act(async () => {
    listeners.forEach((l) => l('background'));
    listeners.forEach((l) => l('active'));
  });
  await run(3000);
};

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  mockPath = '/today';
  mockRaces = [race()];
  mockWorkouts = [];
  listeners = [];
  resetPendingFlags({});
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
    listeners.push(listener as (state: AppStateStatus) => void);
    return { remove: () => undefined } as ReturnType<typeof AppState.addEventListener>;
  });
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('mindsetModel', () => {
  test('five minutes in all', () => {
    expect(MINDSET_STEPS.reduce((total, s) => total + s.sec, 0)).toBe(300);
  });

  test('important = A, or B with a goal; the day before and race day', () => {
    expect([race(), race({ priority: 'B' }), race({ priority: 'B', goal: ' ' }), race({ priority: 'C' })].map(isImportantRace)).toEqual([true, true, false, false]);
    expect([2, 1, 0, -1].map((d) => mindsetDue(race({ date: addDays(TODAY, d) }), TODAY))).toEqual([false, true, true, false]);
  });

  test('only what was really done, and nothing made up without data', () => {
    const p = preparationOf(
      [
        session({ id: 'a', sport: 'bike', title: 'Tirada larga', completed: { durationMin: 190, distanceM: 92000, score: 100 }, isKey: true }),
        session({ id: 'b', sport: 'run', completed: { durationMin: 50 } }),
        session({ id: 'c', sport: 'run', status: 'skipped', completed: null }),
        session({ id: 'd', sport: 'swim', status: 'planned', completed: null }),
      ],
      TODAY,
      95,
    );
    expect(p).toMatchObject({ sessions: 2, minutes: 240, weeks: 2, toughest: { title: 'Tirada larga' } });
    expect(p.bySport.map((s) => [s.sport, s.distanceM])).toEqual([['bike', 92000], ['run', 0]]);
    expect(p.best).toEqual([
      { label: 'Bici más larga', value: "3h 10' · 92 km" },
      { label: 'Carrera más larga', value: "50'" },
      { label: 'Tu semana más grande', value: '4h' },
      { label: 'Sesiones clave hechas', value: '1' },
      { label: 'Sesiones clavadas', value: '1' },
    ]);
    expect(preparationOf([], TODAY, 95)).toEqual({ sessions: 0, minutes: 0, weeks: 0, bySport: [], best: [], toughest: null });
  });
});

describe('useMindsetPrompt', () => {
  test('opens on every entry until it is done', async () => {
    await renderHook(() => useMindsetPrompt(TODAY, []));
    await enter();
    await enter();
    expect(mockRouter.push).toHaveBeenCalledTimes(2);
    expect(mockRouter.push).toHaveBeenLastCalledWith('/mindset?race=r1');
    await act(async () => resetPendingFlags({ mindset: { [`r1:${addDays(TODAY, 1)}`]: 'Paso a paso' } }));
  });

  test('not once done, nor after racing, nor over another screen, nor for a C race', async () => {
    const quiet = async (workouts: Workout[] = []) => {
      const view = await renderHook(() => useMindsetPrompt(TODAY, workouts));
      await enter();
      expect(mockRouter.push).not.toHaveBeenCalled();
      await view.unmount();
    };
    resetPendingFlags({ mindset: { [`r1:${addDays(TODAY, 1)}`]: 'Paso a paso' } });
    await quiet();
    resetPendingFlags({});
    mockRaces = [race({ priority: 'C' })];
    await quiet();
    mockRaces = [race({ date: TODAY })];
    await quiet([session({ date: TODAY })]);
    mockRaces = [race()];
    mockPath = '/week';
    await quiet();
  });
});

describe('MindsetScreen', () => {
  test('each step waits for its time; at the end the phrase is remembered', async () => {
    mockWorkouts = [session({ sport: 'bike', title: 'Tirada larga', completed: { durationMin: 190, distanceM: 92000 } })];
    await render(<MindsetScreen />);
    for (const step of MINDSET_STEPS) {
      expect(screen.getAllByText(step.title).length).toBeGreaterThan(0);
      const label = step.id === 'phrase' ? 'Listo' : 'Seguir';
      expect(screen.queryByRole('button', { name: label })).toBeNull();
      if (step.id === 'work') expect(screen.getByText('92 km')).toBeTruthy();
      if (step.id === 'wall') expect(screen.getByText('Tirada larga')).toBeTruthy();
      if (step.id === 'see') expect(screen.getByText('La meta. Tu objetivo: Bajar de 5 h 15.')).toBeTruthy();
      if (step.id === 'phrase') await fireEvent.press(screen.getByText('Fuerte y en calma'));
      await run(step.sec * 1000);
      await fireEvent.press(screen.getByRole('button', { name: label }));
    }
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
    const flags = await renderHook(() => usePendingFlags());
    expect(flags.result.current?.mindset).toEqual({ [`r1:${addDays(TODAY, 1)}`]: 'Fuerte y en calma' });
  });

  test('«Ahora no» closes without marking it as done', async () => {
    await render(<MindsetScreen />);
    await fireEvent.press(screen.getByRole('button', { name: 'Ahora no' }));
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
    const flags = await renderHook(() => usePendingFlags());
    expect(flags.result.current?.mindset).toBeUndefined();
  });
});
