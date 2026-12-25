/** The guided session on screen: with the coach to the end, only listening, the list, two people on one phone, and the relaxing mode. */
import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQueryClient } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import * as Speech from 'expo-speech';
import { useEffect } from 'react';
import { Dimensions } from 'react-native';

import { resetOfflineQueueForTests } from '@/data/offline/offlineQueue';
import { qk } from '@/data/queries';
import { exerciseById } from '@/domain/gym/catalogue';
import type { LiveState } from '@/domain/gym/session';
import type { TableItem } from '@/domain/gym/types';
import { DEFAULT_LOOK } from '@/features/buddy/lookModel';
import { closeModal } from '@/features/workouts/ModalClose';

import type { SessionDriver } from '../session/driver';
import { SessionScreen } from '../session/SessionScreen';
import { useSoloDriver } from '../session/useSoloDriver';
import { kept, ME, NOW, PAIR, pass, prepare, server, setOnline, TABLE, wrapper } from './sessionKit';

jest.mock('../useTableInput', () => ({ useTableInput: () => ({ settings: { goal: 'strength', tone: null, figure: 'woman' }, unwell: false }) }));
const mockAwake = { count: 0 };
jest.mock('expo-keep-awake', () => {
  const react = jest.requireActual<typeof import('react')>('react');
  return {
    useKeepAwake: () =>
      react.useEffect(() => {
        mockAwake.count += 1;
        return () => void (mockAwake.count -= 1);
      }, []),
  };
});
jest.mock('expo-router', () => ({ router: { dismissTo: jest.fn(), push: jest.fn() } }));
jest.mock('@/features/workouts/ModalClose', () => ({ closeModal: jest.fn() }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('expo-speech', () => ({ getAvailableVoicesAsync: jest.fn(async () => []), speak: jest.fn(), stop: jest.fn(async () => undefined) }));
/** Whether the phone has a recogniser, and what listens to its events. */
const mockEars = { ready: false, on: {} as Record<string, (event: object) => void> };
jest.mock('expo-speech-recognition', () => ({
  ExpoSpeechRecognitionModule: {
    setCategoryIOS: jest.fn(),
    setAudioSessionActiveIOS: jest.fn(),
    isRecognitionAvailable: () => mockEars.ready,
    supportsOnDeviceRecognition: () => mockEars.ready,
    requestPermissionsAsync: async () => ({ granted: true }),
    getPermissionsAsync: async () => ({ granted: true }),
    start: jest.fn(),
    abort: jest.fn(),
  },
  useSpeechRecognitionEvent: (name: string, listener: (event: object) => void) => void (mockEars.on[name] = listener),
}));

const speak = jest.mocked(Speech.speak);
/** Everything said so far; each line ends at once, as if it were very short. */
const said = () => speak.mock.calls.map(([text]) => text);

let latest: SessionDriver;
function Solo({ toSave }: { toSave?: boolean }) {
  const driver = useSoloDriver();
  useEffect(() => {
    latest = driver;
  });
  return <SessionScreen driver={driver} mode={driver.mode} onMode={driver.setMode} sessionId={driver.sessionId ?? ''} pending={driver.pending} toSave={toSave} />;
}

async function open(toSave?: boolean) {
  await render(<Solo toSave={toSave} />, { wrapper: wrapper() });
  await pass(0);
}
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const press = (name: string | RegExp) => fireEvent.press(button(name));
const mine = (): LiveState['sets'][string] => latest.state!.sets[ME] ?? {};

beforeEach(async () => {
  jest.useFakeTimers({ now: NOW });
  jest.clearAllMocks();
  speak.mockImplementation((_text, options) => void setTimeout(() => (options?.onDone as (() => void) | undefined)?.(), 10));
  mockEars.ready = false;
  resetOfflineQueueForTests();
  await AsyncStorage.clear();
  server.workouts = [];
  server.logs = [];
  setOnline(true);
});
afterEach(() => {
  jest.useRealTimers();
});

describe('with the coach', () => {
  test('from hello to saved: it explains, counts, asks for the weight and says goodbye', async () => {
    await prepare();
    await open();
    await pass(9_000);
    expect(said().join(' ')).toMatch(/Hola, Ana/);
    expect(screen.getByText('Sentadilla goblet')).toBeTruthy();
    await pass(4_000);
    expect(said()).toContain('Sentadilla goblet.');
    await press('Empezar');

    expect(screen.getByLabelText('8 repeticiones · 12 kg')).toBeTruthy();
    await pass(1_000);
    await press('Hecha');
    expect(screen.getByText('+15 s')).toBeTruthy();
    expect(screen.getByText('Después: serie 2 de 2')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('Peso +'));
    await fireEvent.press(screen.getByTestId('Repeticiones −'));
    expect(mine()['main-1/0']).toMatchObject({ reps: 7, kg: 13 });
    expect(screen.queryByText('Duro')).toBeNull();
    await press('15 segundos más');
    await pass(31_000);
    expect(screen.getByText('+15 s')).toBeTruthy();
    expect(said()).not.toContain('Uno.');
    await pass(15_000);
    expect(said()).toContain('Uno.');
    expect(screen.getByLabelText('8 repeticiones · 13 kg')).toBeTruthy();

    // Anywhere on the stage, and only once however many times.
    await fireEvent.press(screen.getByTestId('stage'));
    await fireEvent.press(screen.getByTestId('stage'));
    expect(Object.keys(mine())).toEqual(['main-1/0', 'main-1/1']);
    await fireEvent.press(screen.getByRole('radio', { name: 'Duro' }));
    expect(mine()['main-1/1']).toMatchObject({ feel: 'hard' });
    // The explanation was part of the rest: without it, the rest is still there.
    await press('Siguiente');
    expect(screen.getByText('+15 s')).toBeTruthy();
    // Time to get in place before the clock of the plank.
    await press('Seguir');
    await pass(13_000);
    expect(screen.getByText('12')).toBeTruthy();
    await pass(12_000);
    expect(mine()['main-2/0']).toMatchObject({ sec: 20 });
    await pass(9_000);

    expect(screen.getByText('Hecho')).toBeTruthy();
    await press('7');
    await press('Guardar');
    await pass(0);
    expect(server.workouts).toEqual([expect.objectContaining({ status: 'completed', completed: expect.objectContaining({ rpe: 7 }) })]);
    expect(server.logs[0]).toMatchObject({ exerciseId: 'goblet-squat', feel: 'hard', sets: [{ reps: 7, kg: 13 }, { reps: 8, kg: 13 }] });
    // Not back to the table, which would start it again.
    expect(closeModal).not.toHaveBeenCalled();
    expect([router.dismissTo, router.push].map((go) => jest.mocked(go).mock.calls)).toEqual([[['/today']], [['/workout/w1']]]);
    expect(await kept()).toBeNull();
  });

  test('without voice everything goes on just the same', async () => {
    await prepare({ table: { ...TABLE, items: [TABLE.items[1]!] } });
    await open();
    await press('Quitar la voz');
    speak.mockClear();
    await pass(9_000);
    await press('Siguiente');
    await pass(26_000);
    expect(mine()['main-1/0']).toMatchObject({ sec: 20 });
    expect(speak).not.toHaveBeenCalled();
  });

  test('the icons say what they do, and what the coach holds is seen on the night blue', async () => {
    await prepare();
    await open();
    ['Di hecha', 'Voz', 'Escuchar', 'Lista'].forEach((word) => expect(screen.getByText(word)).toBeTruthy());
    // Resting it stands with its dumbbell.
    await press('Siguiente');
    await press('Siguiente');
    await pass(1_000);
    await press('Hecha');
    // #C7D2E2, as the drawing library writes it.
    expect(JSON.stringify(screen.toJSON()).includes(String(0xffc7d2e2))).toBe(true);
  });

  test('without voice, what the coach says in a set is written', async () => {
    await prepare();
    await open();
    await press('Siguiente');
    await press('Siguiente');
    await pass(1_000);
    const words = said().at(-1)!;
    expect(words).toMatch(/ocho repeticiones/);
    expect(screen.queryByText(words)).toBeNull();
    await press('Quitar la voz');
    expect(screen.getByText(words)).toBeTruthy();
  });

  test('when the phone cannot hear, the microphone goes off and it says so', async () => {
    const notice = /No puedo oírte/;
    await prepare();
    await open();
    await press('Decir «hecha» con la voz');
    expect(screen.getByText(notice)).toBeTruthy();
    expect(button('Decir «hecha» con la voz')).toBeTruthy();
    await pass(7_000);
    expect(screen.queryByText(notice)).toBeNull();

    mockEars.ready = true;
    await press('Decir «hecha» con la voz');
    expect(button('Quitar el micrófono')).toBeTruthy();
    await press('Siguiente');
    await press('Siguiente');
    await pass(2_000);
    await act(async () => mockEars.on.error!({ error: 'service-not-allowed' }));
    expect(screen.getByText(notice)).toBeTruthy();
    expect(button('Decir «hecha» con la voz')).toBeTruthy();
  });

  test('the screen may sleep while paused and on the summary', async () => {
    await prepare({ table: { ...TABLE, items: [TABLE.items[1]!] } });
    await open();
    expect(mockAwake.count).toBe(1);
    await press('Pausa');
    expect(mockAwake.count).toBe(0);
    await press('Seguir');
    await press('Siguiente');
    await press('Siguiente');
    await press('Plancha. Cómo se hace');
    expect(mockAwake.count).toBe(1);
    await press('Seguir');
    await pass(26_000);
    expect(mockAwake.count).toBe(1);
    await press('Seguir');
    expect(screen.getByText('Hecho')).toBeTruthy();
    expect(mockAwake.count).toBe(0);
  });

  test('an exercise is explained in full only the first time', async () => {
    await prepare();
    await open();
    await press('Siguiente');
    await press('Siguiente');
    await pass(0);
    await screen.unmount();
    await prepare();
    await open();
    await press('Siguiente');
    expect(latest.state!.known[ME]).toEqual(['goblet-squat']);
    speak.mockClear();
    await pass(3_000);
    expect(said()).toContain('Ahora, sentadilla goblet.');
  });

  test('the «i» stops the clock and tells it again', async () => {
    await prepare({ table: { ...TABLE, items: [TABLE.items[1]!] } });
    await open();
    await press('Siguiente');
    await press('Siguiente');
    await pass(10_000);
    await press('Plancha. Cómo se hace');
    await pass(60_000);
    expect(said()).toContain('Plancha.');
    expect(mine()).toEqual({});
    await press('Seguir');
    await pass(16_000);
    expect(mine()['main-1/0']).toMatchObject({ sec: 20 });
  });

  test('leaving: back, later, or finishing with what is done', async () => {
    await prepare();
    await open();
    await press('Salir');
    expect(screen.queryByRole('button', { name: 'Terminar y guardar' })).toBeNull();
    await press('Seguir en otro momento');
    expect(closeModal).toHaveBeenCalledTimes(1);
    expect(await kept()).toMatchObject({ id: 's1' });
    await press('Volver');
    await press('Seguir');
    await press('Siguiente');
    await press('Siguiente');
    await pass(1_000);
    await press('Hecha');
    await press('Salir');
    await press('Terminar y guardar');
    await press('Seguir');
    expect(screen.getByText('Hecho')).toBeTruthy();
    expect(screen.getByLabelText(/1.*Serie/)).toBeTruthy();
  });

  test('opened on a day to rest it only offers to save it', async () => {
    await prepare();
    await open();
    await press('Siguiente');
    await press('Siguiente');
    await pass(1_000);
    await press('Hecha');
    await pass(0);
    await screen.unmount();
    speak.mockClear();
    await open(true);
    for (const name of ['Volver', 'Seguir en otro momento']) expect(screen.queryByRole('button', { name })).toBeNull();
    await press('Ahora no');
    expect(closeModal).toHaveBeenCalledTimes(1);
    expect(await kept()).toMatchObject({ id: 's1' });
    await press('Terminar y guardar');
    // No greeting nor goodbye with a cheer: straight to the summary.
    await pass(3_000);
    expect(said()).toEqual([]);
    expect(screen.getByText('Hecho')).toBeTruthy();
    expect(mine()['main-1/0']).toMatchObject({ reps: 8 });
  });

  test('leaving without saving forgets it', async () => {
    await prepare();
    await open();
    await press('Salir');
    await press('Salir sin guardar');
    await pass(0);
    expect(await kept()).toBeNull();
    expect(closeModal).toHaveBeenCalled();
  });
});

test('two people on one phone: each says when they have finished, and each has their weight', async () => {
  await prepare({ plan: PAIR, guests: [{ id: 'guest:1', name: 'Leo', figure: 'man' }] });
  await open();
  await press('Siguiente');
  await press('Siguiente');
  await pass(1_000);
  // A tap anywhere would also mark the one who is still at it.
  await fireEvent.press(screen.getByTestId('stage'));
  expect(mine()).toEqual({});
  await press('Hecha, Ana');
  expect(Object.keys(mine())).toEqual(['a/0']);
  expect(screen.queryByText('+15 s')).toBeNull();
  await press('Hecha, Leo');
  expect(screen.getByText('+15 s')).toBeTruthy();
  await fireEvent.press(screen.getByRole('radio', { name: 'Leo' }));
  await fireEvent.press(screen.getByTestId('Peso +'));
  expect(latest.state!.sets['guest:1']!['a/0']).toMatchObject({ kg: 21 });
  expect(mine()['a/0']).toMatchObject({ kg: 12 });
});

test('two coaches: the one who speaks has their name, and different voices', async () => {
  await prepare({ plan: { members: [ME, 'leo'], slots: [...PAIR.slots, { ...PAIR.slots[0]!, id: 'b' }].map((slot) => ({ ...slot, items: { [ME]: slot.items[ME]!, leo: slot.items['guest:1']! } })) } });
  function Two() {
    const driver = useSoloDriver();
    useEffect(() => {
      latest = driver;
    });
    const coach = (name: string, coachName: string) => ({ name, look: { ...DEFAULT_LOOK, name: coachName }, tone: 'friend' as const, figure: 'man' as const });
    return <SessionScreen driver={{ ...driver, people: { [ME]: coach('Ana', 'Adrián'), leo: coach('Leo', '') } }} mode="coach" onMode={driver.setMode} sessionId="s1" />;
  }
  await render(<Two />, { wrapper: wrapper() });
  await pass(0);
  expect(screen.getByText('Adrián')).toBeTruthy();
  const pitch = () => speak.mock.calls.at(-1)?.[1]?.pitch;
  await pass(1_000);
  const first = pitch();
  await act(async () => latest.push({ type: 'jump', phone: ME, step: 'hello', slot: 'b' }));
  await pass(2_000);
  expect(screen.getByText('Coach de Leo')).toBeTruthy();
  expect(pitch()).not.toBe(first);
});

test('in the same room, the phone whose coach is not speaking shows the same words', async () => {
  const shared = { [ME]: PAIR.slots[0]!.items[ME]!, leo: PAIR.slots[0]!.items['guest:1']! };
  await prepare({ plan: { members: ['leo', ME], slots: [{ ...PAIR.slots[0]!, items: shared }] } });
  function Room() {
    const driver = useSoloDriver();
    useEffect(() => {
      latest = driver;
    });
    const person = (name: string) => ({ name, look: DEFAULT_LOOK, tone: 'friend' as const, figure: 'man' as const });
    const state = driver.state && { ...driver.state, phones: ['leo', ME], at: { ...driver.state.at, leo: driver.state.at[ME]! } };
    return <SessionScreen driver={{ ...driver, state, sameRoom: true, people: { [ME]: person('Ana'), leo: person('Leo') } }} mode="coach" onMode={driver.setMode} sessionId="s1" />;
  }
  await render(<Room />, { wrapper: wrapper() });
  await pass(1_000);
  expect(screen.getByText('Hola, Leo y Ana.')).toBeTruthy();
  expect(speak).not.toHaveBeenCalled();
});

test('with other phones, ending before them asks for the effort too, and leaves once it is saved', async () => {
  await prepare();
  const calls: string[] = [];
  const save = jest.fn<SessionDriver['save']>().mockRejectedValueOnce(new Error('offline'));
  save.mockImplementation(async () => void calls.push('save'));
  function Live() {
    const driver = useSoloDriver();
    const client = useQueryClient();
    useEffect(() => {
      latest = driver;
    });
    return <SessionScreen driver={{ ...driver, connection: 'ok', save, leave: async () => void calls.push(`leave, ${client.setQueryData<{ myWorkoutId: string }>(qk.gymLive('live'), { myWorkoutId: 'joint' })!.myWorkoutId}`) }} mode="coach" onMode={driver.setMode} sessionId="live" />;
  }
  await render(<Live />, { wrapper: wrapper() });
  await pass(0);
  await press('Siguiente');
  await press('Siguiente');
  await pass(120_000);
  await press('Hecha');
  await press('Salir');
  await press('Terminar y guardar');
  expect(screen.getByText('Hecho')).toBeTruthy();
  expect(screen.getByText("2'")).toBeTruthy();
  expect(latest.state!.endedAt).toBeNull();
  await press('7');
  await press('Guardar');
  await pass(0);
  expect(calls).toEqual([]);
  expect(closeModal).not.toHaveBeenCalled();
  await press('Guardar');
  await pass(0);
  // What was on screen, whatever happens to the session of the others.
  expect(save).toHaveBeenLastCalledWith({ rpe: 7 }, expect.objectContaining({ endedAt: expect.any(Number), sets: { [ME]: { 'main-1/0': expect.objectContaining({ reps: 8 }) } } }));
  expect(calls).toEqual(['save', 'leave, joint']);
  expect(router.dismissTo).toHaveBeenCalledWith('/today');
  expect(router.push).toHaveBeenCalledWith('/workout/joint');
});

test('finished without coverage, it is saved by itself when opened again', async () => {
  await prepare({ table: { ...TABLE, items: [TABLE.items[1]!] } });
  await open();
  await press('Siguiente');
  await press('Siguiente');
  await pass(26_000);
  await pass(9_000);
  setOnline(false);
  await press('7');
  await press('Guardar');
  await pass(0);
  expect(await kept()).toMatchObject({ pending: { rpe: 7 } });
  await screen.unmount();
  setOnline(true);
  await open();
  await pass(1_000);
  expect(server.workouts).toEqual([expect.objectContaining({ status: 'completed', completed: expect.objectContaining({ rpe: 7 }) })]);
  expect(await kept()).toBeNull();
});

test('only listening: one button for everything', async () => {
  await prepare({ mode: 'listen' });
  await open();
  await press('Pausa');
  expect(latest.state!.pausedAt).not.toBeNull();
  await press('Seguir');
  await pass(60_000);
  await press('Hecha');
  expect(Object.keys(mine())).toEqual(['main-1/0']);
  await press('Pausa');
  await press('Seguir');
  expect(latest.state!.pausedAt).toBeNull();
});

describe('the list', () => {
  const tick = (name: string) => fireEvent.press(screen.getByRole('checkbox', { name }));

  test('any order, correcting, undoing the last one, and to the end without a voice', async () => {
    await prepare({ mode: 'list' });
    await open();
    await tick('Plancha, serie 1, hecha');
    await tick('Plancha, serie 1, hecha');
    expect(mine()['main-2/0']).toMatchObject({ sec: 20 });
    expect(screen.queryByText('Descanso')).toBeNull();
    // The squats were jumped over, not given up on.
    expect(latest.state!.endedAt).toBeNull();
    await pass(1_000);
    await tick('Sentadilla goblet, serie 1, hecha');
    expect(screen.getByText('Descanso')).toBeTruthy();
    await pass(1_000);
    await tick('Sentadilla goblet, serie 1, hecha');
    expect(mine()['main-1/0']).toBeUndefined();
    await pass(1_000);
    await tick('Sentadilla goblet, serie 1, hecha');
    await press('Serie 1, 8 rep · 12 kg. Cambiar');
    await fireEvent.press(screen.getByTestId('Peso +'));
    expect(button('Serie 1, 8 rep · 13 kg. Cambiar')).toBeTruthy();
    expect(button('Serie 2, 8 rep · 13 kg. Cambiar')).toBeTruthy();
    await tick('Sentadilla goblet, serie 2, hecha');
    expect(screen.getByText('Hecho')).toBeTruthy();
    expect(speak).not.toHaveBeenCalled();
  });

  test('how it felt is only asked where the next table uses it', async () => {
    const [squat, plank] = TABLE.items as [TableItem, TableItem];
    await prepare({ mode: 'list', table: { ...TABLE, items: [{ ...plank, block: 'warmup' }, { ...plank, exerciseId: 'side-plank' }, { ...plank, exerciseId: 'pigeon' }, { ...squat, sets: 1 }] } });
    await open();
    const asks = async (name: string) => {
      await pass(1_000);
      await tick(`${name}, serie 1, hecha`);
      return screen.queryAllByRole('radio', { name: 'Duro' }).length;
    };
    expect(await asks('Plancha')).toBe(0);
    expect(await asks(exerciseById('side-plank')!.name)).toBe(1);
    expect(await asks(exerciseById('pigeon')!.name)).toBe(1);
  });

  test('an exercise with load and no weight yet asks for it', async () => {
    await prepare({ mode: 'list', table: { ...TABLE, items: [{ ...TABLE.items[0]!, kg: null }] } });
    await open();
    expect(button('Serie 1, 8 rep · Poner peso. Cambiar')).toBeTruthy();
  });

  test('on a narrow phone the drawing leaves room for the name', async () => {
    const drawing = (width: number) => JSON.stringify(screen.toJSON()).includes(`"width":${width},"height":${(width * 200) / 240}`);
    await prepare({ mode: 'list' });
    await open();
    await press('Con mi coach');
    await press('Siguiente');
    await press('Lista');
    expect(drawing(112)).toBe(true);
    await act(async () => Dimensions.set({ window: { width: 320, height: 568, scale: 2, fontScale: 1 } }));
    expect(drawing(112)).toBe(false);
    await act(async () => Dimensions.set({ window: { width: 750, height: 1334, scale: 2, fontScale: 2 } }));
  });

  test('to the coach and back without losing the place', async () => {
    await prepare({ mode: 'list' });
    await open();
    await tick('Sentadilla goblet, serie 1, hecha');
    await press('Con mi coach');
    await pass(31_000);
    expect(button('Hecha')).toBeTruthy();
    expect(await kept()).toMatchObject({ mode: 'coach' });
    await press('Lista');
    expect(screen.getByRole('checkbox', { name: 'Sentadilla goblet, serie 1, hecha' }).props.accessibilityState).toMatchObject({ checked: true });
  });
});

test('relaxing: the sound at the start and a meditation at the end', async () => {
  await prepare({ relax: true, table: { goal: 'mobility', minutes: 5, items: [TABLE.items[1]!] } });
  await open();
  await fireEvent.press(screen.getByRole('radio', { name: 'Lluvia' }));
  await press('Siguiente');
  await press('Siguiente');
  await pass(26_000);
  await press('Seguir');
  expect(screen.getByText('¿Meditamos un poco?')).toBeTruthy();
  // Its sound is already chosen: only the minutes are asked for.
  expect(screen.queryByRole('radio')).toBeNull();
  await press('3 minutos');
  await pass(27_000);
  expect(said()).toContain('Coge aire por la nariz.');
  expect(screen.getByText('Inspira')).toBeTruthy();
  await pass(155_000);
  expect(screen.getByText('Hecho')).toBeTruthy();
});
