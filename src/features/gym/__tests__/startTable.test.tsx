/** Starting a table: whose the workout is, and what happens to the one of a session thrown away. */
import { afterEach, beforeEach, expect, jest, test } from '@jest/globals';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, renderHook } from '@testing-library/react-native';
import { router } from 'expo-router';

import type { UUID, Workout } from '@/domain/types';
import { confirmAsync } from '@/features/workouts/confirm';

import { useStartTable, type StartInput } from '../table/useStartTable';
import { kept, NOW, pass, prepare, server, setOnline, TABLE, wrapper } from './sessionKit';

jest.mock('expo-router', () => {
  const react = jest.requireActual<typeof import('react')>('react');
  return { router: { push: jest.fn() }, useFocusEffect: (effect: () => void) => react.useEffect(effect, [effect]) };
});
jest.mock('@/features/workouts/confirm', () => ({ confirmAsync: jest.fn(async () => true) }));

beforeEach(async () => {
  jest.useFakeTimers({ now: NOW });
  jest.clearAllMocks();
  await AsyncStorage.clear();
  server.workouts = [];
  setOnline(true);
});
afterEach(() => {
  jest.useRealTimers();
});

/** Starts from the table screen, which keeps the id it is given. */
async function opened() {
  const { result, rerender } = await renderHook(() => useStartTable(), { wrapper: wrapper() });
  await pass(0);
  let made: UUID | null = null;
  const start = async (workoutId: UUID | null = made) => {
    const input: StartInput = { table: TABLE, workoutId, today: '2026-12-26', mode: 'coach', relax: false, onCreated: (id) => (made = id) };
    await act(async () => result.current.start(input));
    await pass(0);
    await rerender(undefined);
  };
  return Object.assign(start, { goesOn: (id: UUID | null) => result.current.goesOn(id) });
}
const ids = () => server.workouts.map((w) => w.id);

test('the session knows whether its workout was made for it, also when it starts again', async () => {
  server.workouts = [{ id: 'plan', status: 'planned', steps: [] } as unknown as Workout];
  const start = await opened();
  await start();
  expect(await kept()).toMatchObject({ workoutId: 'w2', made: true });
  await prepare({ workoutId: 'w2', made: true, state: {} });
  const again = await opened();
  await again('plan');
  expect(await kept()).toMatchObject({ workoutId: 'plan', made: false });
});

test('«Empezar otra» takes away the workout made for the old one, never one of the plan', async () => {
  server.workouts = [{ id: 'old', status: 'planned', steps: [] }, { id: 'plan', status: 'planned', steps: [] }] as unknown as Workout[];
  await prepare({ workoutId: 'old', made: true, state: {} });
  jest.mocked(confirmAsync).mockResolvedValueOnce(false);
  await (await opened())('plan');
  expect(ids()).toEqual(['old', 'plan']);
  await (await opened())('plan');
  expect(confirmAsync).toHaveBeenCalledTimes(2);
  expect(ids()).toEqual(['plan']);

  await prepare({ workoutId: 'plan', state: {} });
  await (await opened())();
  expect(ids()).toContain('plan');
});

test('one of this workout left halfway goes on, without asking and without touching it', async () => {
  const session = { workoutId: 'plan', state: { sets: {} } };
  await prepare(session);
  const start = await opened();
  expect([start.goesOn('plan'), start.goesOn('other'), start.goesOn(null)]).toEqual([true, false, false]);
  await start('plan');
  expect(confirmAsync).not.toHaveBeenCalled();
  expect(router.push).toHaveBeenCalledWith('/gym/session');
  expect(await kept()).toMatchObject(session);
});

test('and so does the joint one of this workout', async () => {
  await AsyncStorage.setItem('rti.gym.live.v1.me.live1', JSON.stringify({ live: { id: 'live1', createdAt: '2026-12-26' } }));
  const start = await opened();
  expect([start.goesOn('joint'), start.goesOn('plan')]).toEqual([true, false]);
  await start('joint');
  expect(router.push).toHaveBeenCalledWith('/gym/session?live=live1');
  expect(await kept()).toBeNull();
});
