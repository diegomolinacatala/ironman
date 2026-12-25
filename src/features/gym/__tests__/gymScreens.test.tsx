/** The browsing screens against the demo repository (real hooks): the table, how it starts, and the hub. */
import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient, QueryClientProvider, focusManager } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';

import GymHub from '@/app/gym/index';
import GymTable from '@/app/gym/table';
import GymExercise from '@/app/gym/exercise/[id]';
import GymExercises from '@/app/gym/exercises';
import GymSettingsRoute from '@/app/settings/gym';
import { AuthContext, RepositoryContext } from '@/data/context';
import { createDemoRepository, type DemoRepository } from '@/data/demo/DemoRepository';
import { RepositoryError, type Repository } from '@/data/repository';
import { addDays, todayISO } from '@/domain/dates';
import { EXERCISES, exerciseById } from '@/domain/gym/catalogue';
import { tableSteps } from '@/domain/gym/steps';
import type { GymSettings } from '@/domain/gym/types';
import { StepsSection } from '@/features/workouts/detail/StepsSection';

import { prepareSession, readCurrentSession, saveCurrentSession } from '../currentSession';

const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: jest.fn(() => true) };
let mockParams: Record<string, string> = {};
/** What runs when the screen comes back to the front. */
const mockFocused = new Set<() => void>();
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof import('react')>('react');
  return {
    get router() {
      return mockRouter;
    },
    useLocalSearchParams: () => mockParams,
    useFocusEffect: (effect: () => void) =>
      useEffect(() => {
        mockFocused.add(effect);
        effect();
        return () => void mockFocused.delete(effect);
      }, [effect]),
    Stack: { Screen: () => null },
  };
});
jest.mock('react-native-safe-area-context', () => (jest.requireActual('react-native-safe-area-context/jest/mock') as { default: object }).default);
jest.setTimeout(60000);

const SETTINGS: GymSettings = { goal: 'muscle', place: 'gym', equipment: [], minutes: 45, figure: 'man', progress: true, tone: null };
const today = todayISO();
let repo: DemoRepository;
let userId = '';

async function open(Screen: () => React.ReactNode, params: Record<string, string> = {}) {
  mockParams = params;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { gcTime: Infinity } } });
  return render(
    <RepositoryContext.Provider value={repo as Repository}>
      <AuthContext.Provider value={{ session: { userId, email: null }, isLoading: false }}>
        <QueryClientProvider client={client}>
          <Screen />
        </QueryClientProvider>
      </AuthContext.Provider>
    </RepositoryContext.Provider>,
  );
}
const button = (name: string | RegExp) => screen.findByRole('button', { name }, { timeout: 15000 });
const press = async (name: string | RegExp) => fireEvent.press(await button(name));
const swaps = () => screen.getAllByRole('button', { name: /^Cambiar (?!el peso)/ }).map((b) => String(b.props.accessibilityLabel).replace('Cambiar ', ''));
const todayGym = async () => (await repo.listWorkouts({ from: today, to: today })).filter((w) => w.steps.some((s) => s.exercise));
const started = () => waitFor(() => expect(mockRouter.push).toHaveBeenCalledWith('/gym/session'), { timeout: 15000 });

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  repo = createDemoRepository({ persistDebounceMs: 0, friendDelayMs: 60_000 });
  userId = (await repo.auth.signInWithApple()).userId;
  for (const event of await repo.listLifeEvents({ from: '2020-01-01', to: '2040-01-01' })) await repo.deleteLifeEvent(event.id);
});
afterEach(() => {
  jest.restoreAllMocks();
});

describe('table', () => {
  beforeEach(async () => {
    await repo.saveGymSettings(SETTINGS);
  });

  test('opened without coverage it still knows the injury, the weights and the level of last time', async () => {
    await repo.createLifeEvent({ kind: 'injury', title: 'Rodilla', bodyArea: 'knee', startDate: today, endDate: today, severity: 2 } as Parameters<DemoRepository['createLifeEvent']>[0]);
    const first = await open(GymTable, { goal: 'muscle', place: 'gym', minutes: '45' });
    await button('Con mi coach');
    const online = swaps();
    await waitFor(async () => expect(await AsyncStorage.getItem('rti.gym.athlete.v1')).toContain('knee'));
    await first.unmount();

    for (const method of ['listLifeEvents', 'getGymSettings', 'listExerciseLogs', 'getMyProfile'] as const) jest.spyOn(repo, method).mockRejectedValue(new RepositoryError('network', 'Sin conexión.'));
    await open(GymTable, { goal: 'muscle', place: 'gym', minutes: '45' });
    await button('Con mi coach');
    expect(swaps()).toEqual(online);
    expect(online.some((name) => EXERCISES.find((e) => e.name === name)?.stress.includes('knee'))).toBe(false);
    expect(screen.queryByText(/No se han podido cargar/)).toBeNull();
  });

  test('starting alone creates one session today, however many taps, and starting again uses the same', async () => {
    const before = (await todayGym()).length;
    await open(GymTable, { goal: 'muscle', place: 'gym', minutes: '45' });
    const go = await button('Con mi coach');
    const create = jest.spyOn(repo, 'createWorkout');
    await act(async () => {
      fireEvent.press(go);
      fireEvent.press(go);
    });
    await started();
    expect(create).toHaveBeenCalledTimes(1);
    const made = await todayGym();
    expect(made).toHaveLength(before + 1);
    const session = await readCurrentSession(userId);
    expect(session).toMatchObject({ mode: 'coach', relax: false, state: null, table: { goal: 'muscle' } });
    expect(made.map((w) => w.id)).toContain(session?.workoutId);
    // The screen does not hear that the session opened: here it stays busy.
    expect(mockRouter.push).toHaveBeenCalledTimes(1);
  });

  test('without coverage it starts all the same', async () => {
    await open(GymTable, { goal: 'fit', place: 'home', minutes: '30' });
    jest.spyOn(repo, 'createWorkout').mockRejectedValue(new RepositoryError('network', 'Sin conexión.'));
    await press('Como lista');
    await started();
    expect(await readCurrentSession(userId)).toMatchObject({ workoutId: null, mode: 'list' });
  });

  test('a request that hangs does not hold it back, and if it lands later it is not a second session', async () => {
    await open(GymTable, { goal: 'fit', place: 'home', minutes: '30' });
    await button('Con mi coach');
    const real = repo.createWorkout.bind(repo);
    let land: () => void = () => undefined;
    jest.spyOn(repo, 'createWorkout').mockImplementation(async (draft) => {
      await new Promise<void>((resolve) => (land = resolve));
      return real(draft);
    });
    const before = (await todayGym()).length;
    await press('Con mi coach');
    await started();
    expect(await readCurrentSession(userId)).toMatchObject({ workoutId: null });
    const removed = jest.spyOn(repo, 'deleteWorkout');
    await act(async () => land());
    await waitFor(() => expect(removed).toHaveBeenCalledTimes(1));
    await waitFor(async () => expect(await todayGym()).toHaveLength(before));
  });

  test('a session of the plan keeps its id, with the table in its steps, even if it cannot be saved', async () => {
    const planned = await repo.createWorkout({ date: today, sport: 'strength', title: 'Fuerza de base', durationMin: 40, intensity: 'tempo', steps: [] });
    await open(GymTable, { workoutId: planned.id });
    await screen.findByText('Fuerza de base', {}, { timeout: 15000 });
    expect(screen.queryByText('Otra tabla')).toBeNull();
    const update = jest.spyOn(repo, 'updateWorkout').mockRejectedValue(new RepositoryError('network', 'Sin conexión.'));
    await press('Solo escuchar');
    await started();
    expect(update).toHaveBeenCalledWith(planned.id, expect.objectContaining({ steps: expect.arrayContaining([expect.objectContaining({ exercise: expect.any(String) })]) }));
    expect(await readCurrentSession(userId)).toMatchObject({ workoutId: planned.id, mode: 'listen' });
  });

  test('an exercise is changed for another, and «Otra tabla» makes a different one', async () => {
    await open(GymTable, { goal: 'muscle', place: 'gym', minutes: '45' });
    await button('Con mi coach');
    const before = swaps();
    const at = before.length - 3;
    await press(`Cambiar ${before[at]}`);
    const options = (await screen.findAllByRole('button')).filter((b) => /\. (Sin material|Mancuernas|Barra|Máquina|Polea|Goma|Pesa rusa|Banco|Cajón)/.test(String(b.props.accessibilityLabel)));
    const name = String(options[0]!.props.accessibilityLabel).split('. ')[0];
    await fireEvent.press(options[0]!);
    await waitFor(() => expect(swaps()[at]).toBe(name));
    expect(swaps().filter((_, i) => i !== at)).toEqual(before.filter((_, i) => i !== at));
    await press('Otra tabla');
    await waitFor(() => expect(swaps()).not.toEqual(before));
  });

  test('without history it starts light; a weight written by hand goes to the session', async () => {
    await open(GymTable, { goal: 'muscle', place: 'gym', minutes: '45' });
    await button('Con mi coach');
    expect(screen.queryByText('Hoy me siento fuerte')).toBeNull();
    const weight = screen.getAllByRole('button', { name: /^Poner peso a / })[0]!;
    const name = String(weight.props.accessibilityLabel).replace('Poner peso a ', '');
    await fireEvent.press(weight);
    expect(await screen.findByText('Si es la primera vez, empieza ligero.')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText(/^Peso.*\(kg\)$/), '9999');
    await press('Guardar');
    expect(await screen.findByText('Escribe un peso de hasta 500 kg.')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText(/^Peso.*\(kg\)$/), '22,5');
    await press('Guardar');
    expect(await screen.findByText(/^22,5 kg/)).toBeTruthy();
    await press('Con mi coach');
    await started();
    const table = (await readCurrentSession(userId))!.table;
    expect(table.items.find((i) => exerciseById(i.exerciseId)?.name === name)?.kg).toBe(22.5);
  });

  test('«Hoy me siento fuerte» raises the weights, and is not offered with an injury', async () => {
    await open(GymTable, { goal: 'muscle', place: 'gym', minutes: '45' });
    await button('Con mi coach');
    await press('Con mi coach');
    await started();
    const item = (await readCurrentSession(userId))!.table.items.find((i) => exerciseById(i.exerciseId)?.load && i.reps)!;
    await AsyncStorage.clear();
    await repo.saveExerciseLogs([{ sessionId: 's', workoutId: null, date: today, exerciseId: item.exerciseId, sets: [{ reps: item.reps!.min, kg: 80 }], targetReps: item.reps!.max, feel: 'ok' }]);
    const planned = (await todayGym()).at(-1)!;
    await screen.unmount();
    await open(GymTable, { workoutId: planned.id });
    await fireEvent(await screen.findByLabelText('Hoy me siento fuerte', {}, { timeout: 15000 }), 'valueChange', true);
    await waitFor(() => expect(screen.queryByText(/^80 kg/)).toBeNull());
    expect(screen.getByText(/^8[1-9],?5? kg/)).toBeTruthy();
    await screen.unmount();
    await repo.createLifeEvent({ kind: 'injury', title: 'Dedo', startDate: today, endDate: today, severity: 1, bodyArea: 'other' });
    await open(GymTable, { workoutId: planned.id });
    await button('Con mi coach');
    expect(screen.queryByLabelText('Hoy me siento fuerte')).toBeNull();
  });

  test.each([
    ['dolor en el pecho', { kind: 'illness', title: 'Dolor en el pecho', severity: 1 }, /nada de entrenar hasta la valoración médica/],
    ['fiebre', { kind: 'illness', title: 'Fiebre', severity: 2 }, /descanso total/],
    ['lesión grave', { kind: 'injury', title: 'Espalda', bodyArea: 'back', severity: 3 }, /^Con una lesión fuerte, hoy descanso/],
  ] as const)('told to rest (%s) there is no table, made or planned, nor a way to start one', async (_name, bad, note) => {
    const planned = await repo.createWorkout({ date: today, sport: 'strength', title: 'Fuerza de base', durationMin: 40, intensity: 'tempo', steps: [] });
    await repo.createLifeEvent({ startDate: today, endDate: today, ...bad });
    const ways: Record<string, string>[] = [{ goal: 'strength', place: 'gym', minutes: '45' }, { workoutId: planned.id }];
    for (const params of ways) {
      await open(GymTable, params);
      expect(await screen.findByText(note, {}, { timeout: 15000 })).toBeTruthy();
      expect(screen.getAllByRole('button').map((b) => String(b.props.accessibilityLabel))).toEqual(['Ejercicios']);
      await screen.unmount();
    }
    const halfway = { id: 'c', userId, workoutId: null, table: { goal: 'fit' as const, minutes: 20, items: [] }, plan: null, guests: [], mode: 'coach' as const, relax: false };
    // Opened and nothing done: nothing to save.
    await saveCurrentSession({ ...halfway, state: { step: 3, sets: {} } });
    await open(GymTable, { workoutId: planned.id });
    expect(await screen.findByText(note, {}, { timeout: 15000 })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Guardar lo que hiciste' })).toBeNull();
    await screen.unmount();
    await saveCurrentSession({ ...halfway, state: { step: 3, sets: { [userId]: { 'main-1/0': { reps: 8, at: 1 } } } } });
    await open(GymTable, { workoutId: planned.id });
    await press('Guardar lo que hiciste');
    expect(mockRouter.push).toHaveBeenLastCalledWith('/gym/session?save=1');
    await screen.unmount();
    mockRouter.push.mockClear();
    await open(GymHub);
    expect(await screen.findByText(note, {}, { timeout: 15000 })).toBeTruthy();
    for (const name of ['Seguir', 'Crear tabla', /^Fuerza de base/]) expect(screen.queryByRole('button', { name })).toBeNull();
    expect(screen.getByRole('button', { name: 'Ejercicios' })).toBeTruthy();
    // What was left halfway can still be saved.
    await press('Guardar lo que hiciste');
    expect(mockRouter.push).toHaveBeenLastCalledWith('/gym/session?save=1');
  });

  test('the first days back, a heavy session of the plan is a light table', async () => {
    await repo.saveGymSettings({ ...SETTINGS, goal: 'strength' });
    await repo.saveExerciseLogs([{ sessionId: 's', workoutId: null, date: addDays(today, -9), exerciseId: 'back-squat', sets: [{ reps: 6, kg: 100 }], targetReps: 6, feel: 'easy' }]);
    const items = [{ block: 'main' as const, exerciseId: 'back-squat', sets: 5, reps: { min: 4, max: 6 }, sec: null, restSec: 180, kg: 110 }];
    const planned = await repo.createWorkout({ date: today, sport: 'strength', title: 'Fuerza máxima', durationMin: 25, intensity: 'tempo', steps: tableSteps({ goal: 'strength', minutes: 25, items }) });
    await repo.createLifeEvent({ kind: 'illness', title: 'Fiebre', severity: 2, startDate: addDays(today, -5), endDate: addDays(today, -3) });
    for (const params of [{ workoutId: planned.id }, { goal: 'strength', place: 'gym', minutes: '45' }] as Record<string, string>[]) {
      await AsyncStorage.removeItem('rti.gym.current.v1');
      mockRouter.push.mockClear();
      await open(GymTable, params);
      await button('Con mi coach');
      expect(screen.getByText(/Vuelta progresiva tras la enfermedad/)).toBeTruthy();
      expect(screen.queryByLabelText('Hoy me siento fuerte')).toBeNull();
      await press('Con mi coach');
      await started();
      const { table } = (await readCurrentSession(userId))!;
      expect(table.goal).toBe('fit');
      const main = table.items.filter((i) => i.block === 'main');
      expect(main.length).toBeGreaterThan(1);
      expect(main.every((i) => (i.reps?.min ?? 10) >= 8 && (i.kg ?? 0) < 80)).toBe(true);
      await screen.unmount();
    }
  });

  test('with a smaller injury its note goes above the table', async () => {
    await repo.createLifeEvent({ kind: 'injury', title: 'Codo', startDate: today, endDate: today, severity: 1, bodyArea: 'other' });
    await open(GymTable, { goal: 'muscle', place: 'gym', minutes: '45' });
    await button('Con mi coach');
    expect(screen.getByText(/Mantén solo lo que no te duela/)).toBeTruthy();
  });

  test('without coverage, locking and unlocking the phone keeps the table as it was changed', async () => {
    for (const method of ['listLifeEvents', 'getGymSettings', 'listExerciseLogs', 'getMyProfile'] as const) jest.spyOn(repo, method).mockRejectedValue(new RepositoryError('network', 'Sin conexión.'));
    await open(GymTable, { goal: 'muscle', place: 'gym', minutes: '45' });
    await button('Con mi coach');
    const first = swaps();
    await press('Otra tabla');
    await waitFor(() => expect(swaps()).not.toEqual(first));
    const changed = swaps();
    // The answers do not come at once this time.
    const again = jest.spyOn(repo, 'listLifeEvents').mockReset().mockReturnValue(new Promise(() => undefined));
    await act(async () => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });
    await waitFor(() => expect(again).toHaveBeenCalled());
    expect(swaps()).toEqual(changed);
    focusManager.setFocused(undefined);
  });

  test('a link to a run is not a table: its steps stay', async () => {
    const run = await repo.createWorkout({ date: today, sport: 'run', title: 'Rodaje', durationMin: 40, intensity: 'endurance', steps: [] });
    await open(GymTable, { workoutId: run.id });
    expect(await screen.findByText('Entreno no encontrado', {}, { timeout: 15000 })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Con mi coach' })).toBeNull();
  });

  test('back from throwing away the session made here, starting again makes another', async () => {
    await open(GymTable, { goal: 'muscle', place: 'gym', minutes: '45' });
    await press('Con mi coach');
    await started();
    const first = (await readCurrentSession(userId))!.workoutId!;
    await repo.deleteWorkout(first);
    await AsyncStorage.clear();
    mockRouter.push.mockClear();
    const read = jest.spyOn(repo, 'getWorkout');
    await act(async () => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
      mockFocused.forEach((back) => back());
    });
    focusManager.setFocused(undefined);
    await waitFor(() => expect(read).toHaveBeenCalledWith(first));
    await act(async () => void (await Promise.allSettled(read.mock.results.map((r) => r.value))));
    await press('Con mi coach');
    await started();
    const second = (await readCurrentSession(userId))!.workoutId!;
    expect(second).not.toBe(first);
    expect((await todayGym()).map((w) => w.id)).toContain(second);
  });

  test('a session left halfway is not thrown away without asking', async () => {
    await prepareSession({ userId, workoutId: null, table: { goal: 'fit', minutes: 20, items: [] }, mode: 'coach', relax: false });
    await saveCurrentSession({ ...(await readCurrentSession(userId))!, state: { step: 3 } });
    const alert = jest.spyOn(Alert, 'alert').mockImplementation((_title, _message, buttons) => buttons?.find((b) => b.style === 'cancel')?.onPress?.());
    await open(GymTable, { goal: 'fit', place: 'home', minutes: '30' });
    await press('Con mi coach');
    await waitFor(() => expect(alert).toHaveBeenCalledTimes(1));
    expect(mockRouter.push).not.toHaveBeenCalled();
    expect((await readCurrentSession(userId))?.state).toEqual({ step: 3 });
    // And it can be tried again.
    await waitFor(async () => expect((await button('Con mi coach')).props.accessibilityState).toMatchObject({ disabled: false }));
  });

  test('relaxing mode only in mobility; with somebody goes to the waiting room', async () => {
    await open(GymTable, { goal: 'mobility', place: 'home', minutes: '20' });
    const minutes = () => parseInt(String(screen.getByText(/ejercicios$/).props.children), 10);
    const relaxing = await screen.findByLabelText('Modo relajante', {}, { timeout: 15000 });
    const usual = minutes();
    await fireEvent(relaxing, 'valueChange', true);
    // Slower, and with every explanation still to hear.
    expect(minutes()).toBeGreaterThan(usual);
    await press('Con alguien');
    expect(mockRouter.push).toHaveBeenLastCalledWith('/gym/live/new?goal=mobility&minutes=20&place=home');
    mockRouter.push.mockClear();
    await press('Con mi coach');
    await started();
    expect(await readCurrentSession(userId)).toMatchObject({ relax: true, table: { goal: 'mobility' } });
  });
});

describe('table, never asked before', () => {
  const planned = () => repo.createWorkout({ date: today, sport: 'strength', title: 'Fuerza de base', durationMin: 40, intensity: 'tempo', steps: [] });

  test('from Hoy it asks where, with what and the body, keeps it and makes the table again', async () => {
    const { id } = await planned();
    await open(GymTable, { workoutId: id });
    await button('Con mi coach');
    const without = swaps();
    await press('Mancuernas');
    await waitFor(() => expect(swaps()).not.toEqual(without));
    const dumbbells = swaps();
    await fireEvent.press(screen.getByRole('tab', { name: 'Mujer' }));
    await fireEvent.press(screen.getByRole('tab', { name: 'Gimnasio' }));
    await waitFor(() => expect(swaps()).not.toEqual(dumbbells));
    expect(screen.queryByText('Material en casa')).toBeNull();
    await waitFor(async () => expect(await repo.getGymSettings()).toMatchObject({ place: 'gym', equipment: ['dumbbell'], figure: 'woman' }));
    // Still there while it is being answered; the next time, not.
    expect(screen.getByText('Tu cuerpo')).toBeTruthy();
    await screen.unmount();
    await open(GymTable, { workoutId: id });
    await button('Con mi coach');
    expect(screen.queryByText('Tu cuerpo')).toBeNull();
  });

  test('starting without touching anything is an answer', async () => {
    await open(GymTable, { workoutId: (await planned()).id });
    await press('Con mi coach');
    await started();
    await waitFor(async () => expect(await repo.getGymSettings()).toMatchObject({ place: 'home', equipment: [] }));
  });
});

test('the table of a workout left halfway goes on with it', async () => {
  await repo.saveGymSettings(SETTINGS);
  const { id } = await repo.createWorkout({ date: today, sport: 'strength', title: 'Fuerza de base', durationMin: 40, intensity: 'tempo', steps: [] });
  await saveCurrentSession({ id: 'c', userId, workoutId: id, table: { goal: 'fit', minutes: 20, items: [] }, plan: null, guests: [], mode: 'coach', relax: false, state: { step: 3 } });
  await open(GymTable, { workoutId: id });
  await press('Seguir');
  await started();
  expect((await readCurrentSession(userId))?.state).toEqual({ step: 3 });
  expect(screen.queryByRole('button', { name: 'Como lista' })).toBeNull();
});

test('a workout done says the sets that were done, next to what was asked', async () => {
  const items = [{ block: 'main' as const, exerciseId: 'back-squat', sets: 3, reps: { min: 4, max: 6 }, sec: null, restSec: 180, kg: 40 }];
  const made = await repo.createWorkout({ date: today, sport: 'strength', title: 'Fuerza', durationMin: 25, intensity: 'tempo', steps: tableSteps({ goal: 'strength', minutes: 25, items }) });
  await repo.saveExerciseLogs([{ sessionId: 's', workoutId: made.id, date: today, exerciseId: 'back-squat', sets: Array.from({ length: 3 }, () => ({ reps: 6, kg: 30 })), targetReps: 6, feel: 'ok' }]);
  const Done = () => <StepsSection workout={{ ...made, status: 'completed' }} thresholds={null} raceDistance={null} />;
  const Planned = () => <StepsSection workout={made} thresholds={null} raceDistance={null} />;
  await open(Done);
  expect(await screen.findByText('Hecho: 3 × 6 con 30 kg', {}, { timeout: 15000 })).toBeTruthy();
  await screen.unmount();
  await open(Planned);
  expect(screen.getByText('Sentadilla con barra')).toBeTruthy();
  expect(screen.queryByText(/^Hecho/)).toBeNull();
});

describe('hub', () => {
  test('the first time it asks for what is needed, keeps it and makes the table', async () => {
    await open(GymHub);
    await press('Ganar músculo');
    await press('Mancuernas');
    await fireEvent.press(screen.getByRole('tab', { name: 'Mujer' }));
    await press('Crear tabla');
    await waitFor(() => expect(mockRouter.push).toHaveBeenCalledWith('/gym/table?goal=muscle&place=home&minutes=30'));
    expect(await repo.getGymSettings()).toEqual({ goal: 'muscle', place: 'home', equipment: ['dumbbell'], minutes: 30, figure: 'woman', progress: true, tone: null });
    await waitFor(() => expect(screen.queryByText('Material en casa')).toBeNull());
  });

  test('afterwards one tap makes it, and what is open goes first', async () => {
    await repo.saveGymSettings(SETTINGS);
    const planned = await repo.createWorkout({ date: today, sport: 'mobility', title: 'Movilidad de cadera', durationMin: 20, intensity: 'recovery' });
    await prepareSession({ userId, workoutId: null, table: { goal: 'fit', minutes: 20, items: [] }, mode: 'coach', relax: false });
    await saveCurrentSession({ ...(await readCurrentSession(userId))!, state: { step: 3 } });
    await open(GymHub);
    await press('Seguir');
    expect(mockRouter.push).toHaveBeenLastCalledWith('/gym/session');
    expect(screen.queryByText('Tu cuerpo')).toBeNull();
    await press('Crear tabla');
    expect(mockRouter.push).toHaveBeenLastCalledWith('/gym/table?goal=muscle&place=gym&minutes=45');
    await press(/^Movilidad de cadera/);
    expect(mockRouter.push).toHaveBeenLastCalledWith(`/gym/table?workoutId=${planned.id}`);
    await press('Ejercicios');
    expect(mockRouter.push).toHaveBeenLastCalledWith('/gym/exercises');
  });

  test('a finished session that is not saved yet asks to be saved', async () => {
    await repo.saveGymSettings(SETTINGS);
    await prepareSession({ userId, workoutId: null, table: { goal: 'muscle', minutes: 45, items: [] }, mode: 'coach', relax: false });
    await saveCurrentSession({ ...(await readCurrentSession(userId))!, state: { endedAt: 1 }, pending: { rpe: 6 } });
    await open(GymHub);
    await press('Guardar');
    expect(mockRouter.push).toHaveBeenLastCalledWith('/gym/session');
    expect(screen.queryByRole('button', { name: 'Seguir' })).toBeNull();
  });

  test('a session with others that is only on this phone can be gone on with, and is not said twice', async () => {
    await repo.saveGymSettings(SETTINGS);
    const live = { id: 'live-1', createdAt: `${today}T10:00:00.000Z`, status: 'done', hostId: 'h', members: [] };
    await AsyncStorage.setItem(`rti.gym.live.v1.${userId}.live-1`, JSON.stringify({ live, state: {}, offset: 0, forked: true }));
    const list = jest.spyOn(repo, 'listMyLives').mockResolvedValue([]);
    await open(GymHub);
    await press('Seguir');
    expect(mockRouter.push).toHaveBeenLastCalledWith('/gym/session?live=live-1');
    await screen.unmount();
    list.mockResolvedValue([{ ...live, status: 'live' }] as unknown as Awaited<ReturnType<typeof repo.listMyLives>>);
    await open(GymHub);
    await button(/^Entrenar a la vez/);
    expect(screen.queryByRole('button', { name: 'Seguir' })).toBeNull();
    await screen.unmount();
    // On a day to rest the list goes, but not the way to save what was done.
    await repo.createLifeEvent({ kind: 'illness', title: 'Fiebre', severity: 2, startDate: today, endDate: today });
    await open(GymHub);
    await press('Guardar lo que hiciste');
    expect(mockRouter.push).toHaveBeenLastCalledWith('/gym/session?live=live-1&save=1');
    expect(screen.queryByRole('button', { name: /^Entrenar a la vez/ })).toBeNull();
  });

  test('without data it still makes a table', async () => {
    const down = new RepositoryError('network', 'Sin conexión.');
    jest.spyOn(repo, 'getGymSettings').mockRejectedValue(down);
    jest.spyOn(repo, 'listLifeEvents').mockRejectedValue(down);
    await open(GymHub);
    expect(await screen.findByText('No se han podido cargar todos tus datos.', {}, { timeout: 15000 })).toBeTruthy();
    // Unknown is not «never asked»: nothing is saved over what there may be.
    expect(screen.queryByText('Tu cuerpo')).toBeNull();
    await press('Crear tabla');
    expect(mockRouter.push).toHaveBeenCalledWith(expect.stringMatching(/^\/gym\/table\?goal=/));
  });
});

test('library: search and open; the exercise says how, and my weights once there are any', async () => {
  await open(GymExercises);
  await fireEvent.changeText(screen.getByLabelText('Buscar ejercicio'), 'zzz');
  expect(screen.getByText('Ningún ejercicio así.')).toBeTruthy();
  const squat = exerciseById('back-squat')!;
  await fireEvent.changeText(screen.getByLabelText('Buscar ejercicio'), squat.name);
  await press(new RegExp(`^${squat.name}\\.`));
  expect(mockRouter.push).toHaveBeenCalledWith(`/gym/exercise/${squat.id}`);
  await screen.unmount();

  await repo.saveExerciseLogs([
    { sessionId: 'a', workoutId: null, date: '2026-12-01', exerciseId: squat.id, sets: [{ reps: 8, kg: 50 }], targetReps: 8, feel: 'ok' },
    { sessionId: 'b', workoutId: null, date: '2026-12-08', exerciseId: squat.id, sets: [{ reps: 8, kg: 55 }], targetReps: 8, feel: 'ok' },
  ]);
  await open(GymExercise, { id: squat.id });
  expect(screen.getByText(squat.setup)).toBeTruthy();
  expect(await screen.findByText('Mis pesos')).toBeTruthy();
  expect(screen.getByLabelText('55 kg Mejor peso')).toBeTruthy();
  expect(screen.getByLabelText('De 50 kg a 55 kg en 2 sesiones')).toBeTruthy();
});

test('settings: saved together and back', async () => {
  await repo.saveGymSettings(SETTINGS);
  await open(GymSettingsRoute);
  await press('Banco regulable');
  await fireEvent.press(screen.getByRole('tab', { name: 'Exigente' }));
  await fireEvent(screen.getByLabelText('Ir subiendo pesos'), 'valueChange', false);
  await press('Guardar');
  await waitFor(() => expect(mockRouter.back).toHaveBeenCalledTimes(1));
  expect(await repo.getGymSettings()).toEqual({ ...SETTINGS, equipment: ['bench'], tone: 'tough', progress: false });
});
