/** The session of this phone alone: its clock, what it keeps, opening it again, and saving it once, with coverage or without. */
import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, renderHook } from '@testing-library/react-native';
import { AppState } from 'react-native';

import { getOfflineItems, resetOfflineQueueForTests } from '@/data/offline/offlineQueue';
import { reduce, stepOf } from '@/domain/gym/session';
import type { GymTable } from '@/domain/gym/types';

import type { SessionMode } from '../currentSession';
import { tickSet } from '../session/sessionModel';
import { useSoloDriver, type SoloDriver } from '../session/useSoloDriver';
import { kept, ME, NOW, pass, prepare, repo, server, setOnline, TABLE, wrapper } from './sessionKit';

jest.mock('../useTableInput', () => ({ useTableInput: () => ({ settings: { goal: 'strength', tone: null, figure: 'woman' }, unwell: false }) }));

beforeEach(async () => {
  jest.useFakeTimers({ now: NOW });
  jest.clearAllMocks();
  resetOfflineQueueForTests();
  await AsyncStorage.clear();
  server.workouts = [];
  server.logs = [];
  setOnline(true);
});
afterEach(() => {
  jest.useRealTimers();
});

async function start() {
  const hook = await renderHook(() => useSoloDriver(), { wrapper: wrapper() });
  await pass(0);
  const driver = (): SoloDriver => hook.result.current;
  const step = () => stepOf(driver().env!, driver().state!, ME)!;
  const press = (type: 'done' | 'skip') => act(async () => driver().push({ type, phone: ME, step: step().id }));
  /** Does everything that is left, as fast as possible. */
  const toTheEnd = async () => {
    while (driver().state!.endedAt === null) await press(step().kind === 'set' ? 'done' : 'skip');
  };
  return { ...hook, driver, step, press, toTheEnd };
}

test('goes by its clock, waits for «hecha», and every change is kept on the phone', async () => {
  await prepare();
  const { driver, step, press } = await start();
  expect(driver().status).toBe('ready');
  expect(driver().people[ME]).toMatchObject({ name: 'Ana', figure: 'woman', tone: 'friend' });
  expect(step().kind).toBe('hello');
  await pass(9_000);
  expect(step()).toMatchObject({ kind: 'explain', full: true });
  await press('skip');
  await pass(120_000);
  expect(step()).toMatchObject({ kind: 'set', set: 0 });
  await press('done');
  expect(step()).toMatchObject({ kind: 'rest', sec: 30 });
  expect(await kept()).toMatchObject({ state: { sets: { [ME]: { 'main-1/0': { reps: 8, kg: 12 } } } } });
  await pass(31_000);
  expect(step()).toMatchObject({ kind: 'set', set: 1 });
});

test('opened again after closing the app it waits, paused, where it was', async () => {
  await prepare();
  const first = await start();
  await first.press('skip');
  await first.press('skip');
  await first.press('done');
  await first.unmount();
  await pass(3_600_000);
  const { driver, step } = await start();
  expect(driver().state!.pausedAt).not.toBeNull();
  expect(step().kind).toBe('rest');
  await act(async () => driver().push({ type: 'resume' }));
  expect(step()).toMatchObject({ kind: 'rest', sec: 30 });
  await pass(31_000);
  expect(step()).toMatchObject({ kind: 'set', set: 1 });
});

test('in the list the phone may stay in the pocket for the whole table, not for the whole night', async () => {
  const listeners: ((state: string) => void)[] = [];
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((_: string, listener: (state: string) => void) => {
    listeners.push(listener);
    return { remove: () => void listeners.splice(listeners.indexOf(listener), 1) };
  }) as never);
  await prepare({ mode: 'list', table: { ...TABLE, minutes: 40 } });
  const { driver } = await start();
  const away = async (minutes: number) => {
    await act(async () => [...listeners].forEach((l) => l('background')));
    jest.setSystemTime(Date.now() + minutes * 60_000);
    await act(async () => [...listeners].forEach((l) => l('active')));
  };
  await away(35);
  expect(driver().state!.pausedAt).toBeNull();
  await away(500);
  expect(driver().state!.pausedAt).not.toBeNull();
  jest.restoreAllMocks();
});

test('a long time out of the app does not count as training', async () => {
  const listeners: ((state: string) => void)[] = [];
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((_: string, listener: (state: string) => void) => {
    listeners.push(listener);
    return { remove: () => undefined };
  }) as never);
  await prepare();
  const { driver, press } = await start();
  await press('skip');
  await press('skip');
  await act(async () => listeners.forEach((l) => l('background')));
  jest.setSystemTime(NOW + 3_600_000);
  await act(async () => listeners.forEach((l) => l('active')));
  expect(driver().state!.pausedAt).toBeLessThan(NOW + 60_000);
  jest.restoreAllMocks();
});

test('in the list a set by time is not done until it is ticked', async () => {
  await prepare({ mode: 'list', table: { ...TABLE, items: [TABLE.items[1]!] } });
  const { driver, step } = await start();
  await pass(180_000);
  expect(step().kind).toBe('set');
  expect(driver().state!.endedAt).toBeNull();
});

test('in the list, with the phone locked between sets, every minute counts', async () => {
  await prepare({ mode: 'list', table: { ...TABLE, items: [{ ...TABLE.items[0]!, sets: 4 }] } });
  const { driver, step } = await start();
  for (let set = 0; set < 4; set += 1) {
    await act(async () => tickSet(driver().env!, driver().state!, ME, { slot: 'main-1', member: ME }, set, Date.now()).forEach(driver().push));
    if (set === 3) break;
    // Locked: no timer runs until it is taken out again.
    jest.setSystemTime(Date.now() + 240_000);
    await pass(1_000);
    expect(step().kind).toBe('set');
    expect(driver().state).toMatchObject({ pausedAt: null, pausedMs: 0 });
  }
  await act(async () => driver().save());
  expect(server.workouts[0]!.completed).toMatchObject({ durationMin: 12 });
});

describe('from the list to the coach', () => {
  const THREE: GymTable = { ...TABLE, items: [TABLE.items[0]!, { ...TABLE.items[0]!, exerciseId: 'push-up', kg: null }, TABLE.items[1]!] };
  const mode = (driver: () => SoloDriver, to: SessionMode) => act(async () => driver().setMode(to));

  test('what was jumped over in the list is offered, with its explanation', async () => {
    await prepare({ mode: 'list', table: THREE });
    const { driver, step } = await start();
    await act(async () => tickSet(driver().env!, driver().state!, ME, { slot: 'main-2', member: ME }, 0, Date.now()).forEach(driver().push));
    expect(step()).toMatchObject({ next: { slot: 'main-2', set: 1 } });
    await mode(driver, 'coach');
    expect(step()).toMatchObject({ kind: 'explain', slot: 'main-1' });
    expect(driver().state!.sets[ME]).toEqual({ 'main-2/0': expect.objectContaining({ reps: 8 }) });
  });

  test('what was skipped with the coach stays skipped after a look at the list', async () => {
    await prepare({ table: THREE });
    const { driver, step, press } = await start();
    for (let i = 0; i < 4; i += 1) await press('skip');
    expect(step()).toMatchObject({ kind: 'explain', slot: 'main-2' });
    const before = driver().state;
    await mode(driver, 'list');
    await mode(driver, 'coach');
    expect(driver().state).toBe(before);
  });
});

test('saves what the summary showed, not what went on afterwards', async () => {
  await prepare();
  const { driver, press, toTheEnd } = await start();
  await press('skip');
  await press('skip');
  await press('done');
  const shown = reduce(driver().env!, driver().state!, { type: 'finish' }, Date.now());
  await toTheEnd();
  await act(async () => driver().save({}, shown));
  expect(server.logs).toEqual([expect.objectContaining({ exerciseId: 'goblet-squat', sets: [{ reps: 8, kg: 12 }] })]);
});

test('discarding takes away the workout that starting the table made, never one of the plan nor one that is done', async () => {
  const discard = async (made: boolean, status: string) => {
    server.workouts = [{ id: 'w1', status, steps: [] } as never];
    await prepare({ workoutId: 'w1', made });
    const { driver, unmount } = await start();
    await act(async () => driver().leave());
    await pass(0);
    await unmount();
    expect(await kept()).toBeNull();
    return server.workouts.length;
  };
  expect(await discard(true, 'planned')).toBe(0);
  expect(await discard(false, 'planned')).toBe(1);
  expect(await discard(true, 'completed')).toBe(1);
});

test('saves the workout of the plan and its exercises, and forgets the session', async () => {
  server.workouts = [{ id: 'w1', status: 'planned', steps: [] } as never];
  await prepare({ workoutId: 'w1' });
  const { driver, toTheEnd } = await start();
  await toTheEnd();
  await act(async () => driver().save({ rpe: 7 }));
  expect(repo.createWorkout).not.toHaveBeenCalled();
  expect(server.workouts[0]).toMatchObject({ status: 'completed', completed: { rpe: 7, durationMin: 1, source: 'manual' } });
  expect(server.logs).toEqual([
    expect.objectContaining({ sessionId: 's1', workoutId: 'w1', date: '2026-12-26', exerciseId: 'goblet-squat', sets: [{ reps: 8, kg: 12 }, { reps: 8, kg: 12 }], targetReps: 8 }),
    expect.objectContaining({ exerciseId: 'plank' }),
  ]);
  await pass(1000);
  expect(await kept()).toBeNull();
});

test('what the watch had already saved is not written over', async () => {
  server.workouts = [{ id: 'w1', status: 'completed', completed: { source: 'garmin', avgHr: 120, durationMin: 11 }, steps: [] } as never];
  await prepare({ workoutId: 'w1' });
  const { driver, toTheEnd } = await start();
  await toTheEnd();
  await act(async () => driver().save({ rpe: 5 }));
  expect(server.workouts[0]!.completed).toEqual({ source: 'garmin', avgHr: 120, durationMin: 11, rpe: 5 });
});

test('nor when the phone had not heard about it yet', async () => {
  server.workouts = [{ id: 'w1', status: 'planned', steps: [] } as never];
  await prepare({ workoutId: 'w1' });
  const { driver, toTheEnd } = await start();
  await toTheEnd();
  server.workouts = [{ id: 'w1', status: 'completed', completed: { source: 'garmin', avgHr: 120, durationMin: 41 }, steps: [] } as never];
  await act(async () => driver().save({ rpe: 5 }));
  expect(server.workouts[0]!.completed).toEqual({ source: 'garmin', avgHr: 120, durationMin: 41, rpe: 5 });
});

test('without coverage and without a workout it stays finished on the phone, and is saved once when opened again', async () => {
  await prepare();
  const first = await start();
  setOnline(false);
  await first.toTheEnd();
  await act(async () => {
    await expect(first.driver().save({ rpe: 6 })).rejects.toMatchObject({ code: 'network' });
  });
  await pass(0);
  expect(getOfflineItems(ME).map((i) => i.kind)).toEqual(['gym_logs']);
  expect(await kept()).toMatchObject({ id: 's1', pending: { rpe: 6 } });
  await first.unmount();

  setOnline(true);
  const again = await start();
  expect(again.driver().pending).toEqual({ rpe: 6 });
  expect(again.driver().state!.endedAt).not.toBeNull();
  await act(async () => again.driver().save({ rpe: 6 }));
  expect(server.workouts).toHaveLength(1);
  expect(server.workouts[0]).toMatchObject({ status: 'completed', completed: { rpe: 6 } });
  expect(server.logs.map((l) => l.workoutId)).toEqual(['w1', 'w1']);
  expect(getOfflineItems(ME)).toHaveLength(0);
  expect(await kept()).toBeNull();
});

test('a workout whose answer never came is used, not made twice', async () => {
  await prepare();
  const { driver, toTheEnd } = await start();
  await toTheEnd();
  repo.completeWorkout.mockImplementationOnce(async () => {
    throw new Error('closed');
  });
  await act(async () => {
    await expect(driver().save()).rejects.toThrow('closed');
  });
  expect(server.workouts).toHaveLength(1);
  // As if the app had been closed before writing down its id.
  await prepare({ state: driver().state });
  const again = await start();
  await act(async () => again.driver().save());
  expect(repo.createWorkout).toHaveBeenCalledTimes(1);
  expect(server.workouts).toEqual([expect.objectContaining({ status: 'completed' })]);
});

test('a workout deleted meanwhile does not take the session with it', async () => {
  await prepare({ workoutId: 'gone' });
  const { driver, toTheEnd } = await start();
  await toTheEnd();
  await act(async () => driver().save());
  expect(server.workouts).toEqual([expect.objectContaining({ id: 'w1', status: 'completed' })]);
});

test('nothing on the phone, or somebody else’s: there is nothing to run', async () => {
  expect((await start()).driver().status).toBe('gone');
  await prepare({ userId: 'other' });
  expect((await start()).driver().status).toBe('gone');
});
