/** «Hecha» hands-free: what counts as done, and when the microphone is open. */
import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import { act, renderHook } from '@testing-library/react-native';

import { prepareSpeechPlayback, releaseSpeechPlayback } from '../speech/audioSession';
import { askDoneWordPermission, CONFIRM_MS, saysDone, useDoneWord } from '../speech/useDoneWord';

type Fn = jest.Mock<(options?: Record<string, unknown>) => void>;
interface Fake {
  listeners: Record<string, (event: unknown) => void>;
  module: { start: Fn; abort: Fn; requestPermissionsAsync: jest.Mock<() => Promise<{ granted: boolean }>>; getPermissionsAsync: jest.Mock<() => Promise<{ granted: boolean }>>; isRecognitionAvailable: jest.Mock<() => boolean>; supportsOnDeviceRecognition: jest.Mock<() => boolean> };
}

jest.mock('expo-speech-recognition', () => {
  const fake = {
    listeners: {} as Record<string, (event: unknown) => void>,
    module: {
      isRecognitionAvailable: jest.fn(() => true),
      supportsOnDeviceRecognition: jest.fn(() => true),
      requestPermissionsAsync: jest.fn(async () => ({ granted: true })),
      getPermissionsAsync: jest.fn(async () => ({ granted: true })),
      start: jest.fn(),
      abort: jest.fn(),
      setCategoryIOS: jest.fn(),
      setAudioSessionActiveIOS: jest.fn(),
    },
  };
  return {
    fake,
    ExpoSpeechRecognitionModule: fake.module,
    useSpeechRecognitionEvent: (name: string, listener: (event: unknown) => void) => {
      fake.listeners[name] = listener;
    },
  };
});
const { fake } = jest.requireMock<{ fake: Fake }>('expo-speech-recognition');

const emit = (name: string, event: unknown = null) => act(async () => fake.listeners[name]?.(event));
const hear = (transcript: string, isFinal = false) => emit('result', { isFinal, results: [{ transcript }] });
const wait = (ms: number) => act(async () => void (await jest.advanceTimersByTimeAsync(ms)));

describe('saysDone', () => {
  test.each([
    'hecha', 'Hecho.', 'Hecha, hecha', 'lista', 'Listo', 'ya', 'Ya.', 'ya está', 'Ya está, siguiente', 'terminado', 'Terminada', 'siguiente', 'La siguiente',
    'ya he terminado', 'he acabado', 'terminé', 'estoy lista', 'ya está hecha', 'vale, hecha', 'ocho, nueve, diez, hecha', '8 9 10 ya', 'Diez. Hecha.', 'hecha coach',
    'serie hecha', 'siguiente ejercicio', 'HECHA',
  ])('done: %s', (text) => expect(saysDone(text)).toBe(true));

  test.each([
    '', 'ya casi', 'ya casi está', 'casi hecha', 'todavía no', 'aún no está hecha', 'no', 'ya voy', 'ya no puedo más', 'está', 'y está', 'esta serie es dura', 'vale', 'diez',
    'ocho nueve diez', '¿lista?', '¿Ya?', 'lista de la compra', 'la lista', 'hecha polvo', 'estoy hecho polvo', 'qué hecho', 'ya queda poco', 'ya van ocho', 'ya está casi',
    'el siguiente es más duro', 'no he terminado', 'cuando esté lista te digo', 'me falta una y ya', 'ayer', 'yate', 'he hecho ocho', 'que ya',
  ])('not done: %s', (text) => expect(saysDone(text)).toBe(false));
});

describe('useDoneWord', () => {
  const onDone = jest.fn();
  const onUnavailable = jest.fn();
  const mount = async (active = true) => {
    const hook = await renderHook((props: { active: boolean }) => useDoneWord({ active: props.active, onDone, onUnavailable }), { initialProps: { active } });
    await wait(0);
    return hook;
  };

  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    fake.module.getPermissionsAsync.mockResolvedValue({ granted: true });
    // As the real one: every recognition closes with its `end`.
    fake.module.abort.mockImplementation(() => void setTimeout(() => fake.listeners.end?.(null), 10));
  });
  afterEach(async () => {
    await act(async () => releaseSpeechPlayback());
    await wait(3000);
    jest.useRealTimers();
  });

  test('only listens while active, without stopping other apps, and never asks for permission by itself', async () => {
    const { rerender, result, unmount } = await mount(false);
    expect(fake.module.start).not.toHaveBeenCalled();
    await rerender({ active: true });
    await wait(0);
    expect(fake.module.start).toHaveBeenCalledWith(
      expect.objectContaining({ lang: 'es-ES', iosCategory: expect.objectContaining({ categoryOptions: expect.arrayContaining(['mixWithOthers']) }) }),
    );
    await emit('start');
    expect(result.current).toBe(true);
    await rerender({ active: false });
    expect(fake.module.abort).toHaveBeenCalledTimes(1);
    expect(result.current).toBe(false);
    expect(fake.module.requestPermissionsAsync).not.toHaveBeenCalled();
    await unmount();
  });

  test('a final word counts at once, a partial one when nothing follows, and only one per activation', async () => {
    const { rerender, unmount } = await mount();
    await hear('ya');
    await wait(CONFIRM_MS / 2);
    await hear('ya casi');
    await wait(CONFIRM_MS * 2);
    expect(onDone).not.toHaveBeenCalled();
    await hear('Hecha.', true);
    await hear('Hecha.', true);
    expect(onDone).toHaveBeenCalledTimes(1);
    await rerender({ active: false });
    await wait(500);
    await rerender({ active: true });
    await wait(0);
    await hear('siguiente');
    await wait(CONFIRM_MS);
    expect(onDone).toHaveBeenCalledTimes(2);
    await unmount();
  });

  test('what was said a while ago does not spoil the word (iOS 17 repeats it all)', async () => {
    const { unmount } = await mount();
    await hear('madre mía qué duro');
    await wait(2000);
    await hear('madre mía qué duro hecha');
    await wait(CONFIRM_MS);
    expect(onDone).toHaveBeenCalledTimes(1);
    await unmount();
  });

  test('closed while the coach speaks, open again after', async () => {
    const { unmount } = await mount();
    await act(async () => prepareSpeechPlayback());
    expect(fake.module.abort).toHaveBeenCalledTimes(1);
    await hear('hecha', true);
    await wait(1000);
    expect(onDone).not.toHaveBeenCalled();
    expect(fake.module.start).toHaveBeenCalledTimes(1);
    await act(async () => releaseSpeechPlayback());
    await wait(1000);
    expect(fake.module.start).toHaveBeenCalledTimes(2);
    await unmount();
  });

  test('starts again when the recogniser stops by itself, and gives up when it cannot start', async () => {
    const { unmount } = await mount();
    await wait(30_000);
    await emit('end');
    await wait(1000);
    expect(fake.module.start).toHaveBeenCalledTimes(2);
    for (let i = 0; i < 10; i += 1) {
      await emit('end');
      await wait(1000);
    }
    expect(fake.module.start.mock.calls.length).toBeLessThan(7);
    expect(onUnavailable).toHaveBeenCalledTimes(1);
    await unmount();
  });

  test('dictation off: says once that it will not hear anything', async () => {
    const { unmount } = await mount();
    await emit('error', { error: 'service-not-allowed' });
    await emit('error', { error: 'service-not-allowed' });
    await wait(5000);
    expect(onUnavailable).toHaveBeenCalledTimes(1);
    expect(fake.module.start).toHaveBeenCalledTimes(1);
    await unmount();
  });

  test('a phone that would send the voice to Apple cannot turn it on; iOS is asked once it has the permission', async () => {
    fake.module.supportsOnDeviceRecognition.mockReturnValueOnce(false);
    await expect(askDoneWordPermission()).resolves.toBe(false);
    expect(fake.module.requestPermissionsAsync).toHaveBeenCalledTimes(1);
  });

  test('a set that begins long after the last one was closed listens at once, even if its end never came', async () => {
    fake.module.abort.mockImplementation(() => undefined);
    const first = await mount();
    await first.unmount();
    await wait(60_000);
    const second = await mount();
    await wait(10);
    expect(fake.module.start).toHaveBeenCalledTimes(2);
    await emit('end');
    await second.unmount();
  });

  test('without permission nothing happens', async () => {
    fake.module.getPermissionsAsync.mockResolvedValue({ granted: false });
    const { result, unmount } = await mount();
    expect(fake.module.start).not.toHaveBeenCalled();
    expect(result.current).toBe(false);
    fake.module.requestPermissionsAsync.mockResolvedValueOnce({ granted: false });
    await expect(askDoneWordPermission()).resolves.toBe(false);
    await unmount();
  });
});
