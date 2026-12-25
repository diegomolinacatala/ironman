/** The coach's voice in a guided session: who interrupts whom, never late, never stuck, and the audio session around it. */
import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';

import { keepActive, QUIET_MS } from '../speech/audioSession';
import { createGymVoice, speechMs, type SayOptions, type VoiceEngine } from '../speech/gymVoice';
import { pickBodyVoice, type VoiceLike } from '../speech/voices';

interface Spoken {
  text: string;
  options: { voice?: string; pitch: number; rate: number; volume: number; onDone: () => void; onStopped: () => void; onBoundary: () => void };
}

jest.mock('expo-speech', () => ({
  calls: [] as unknown[],
  maxSpeechInputLength: Number.MAX_VALUE,
  getAvailableVoicesAsync: jest.fn(async () => [
    { identifier: 'com.apple.voice.compact.es-ES.Monica', name: 'Mónica', quality: 'Default', language: 'es-ES' },
    { identifier: 'com.apple.voice.compact.es-ES.Jorge', name: 'Jorge', quality: 'Default', language: 'es-ES' },
  ]),
  speak(this: { calls: unknown[] }, text: string, options: unknown) {
    jest.requireMock<{ calls: unknown[] }>('expo-speech').calls.push({ text, options });
  },
  stop: jest.fn(async () => undefined),
}));
jest.mock('expo-speech-recognition', () => ({
  ExpoSpeechRecognitionModule: { setCategoryIOS: jest.fn(), setAudioSessionActiveIOS: jest.fn() },
}));

const speech = jest.requireMock<{ calls: Spoken[]; stop: jest.Mock }>('expo-speech');
const { ExpoSpeechRecognitionModule: session } = jest.requireMock<{
  ExpoSpeechRecognitionModule: { setCategoryIOS: jest.Mock; setAudioSessionActiveIOS: jest.Mock };
}>('expo-speech-recognition');

const settle = () => jest.advanceTimersByTimeAsync(0);
const last = () => speech.calls[speech.calls.length - 1] as Spoken;
const said = () => speech.calls.map((call) => call.text);

let voice: VoiceEngine;
const onSpeaking = jest.fn<(speaking: boolean) => void>();
const say = async (text: string, options: Partial<SayOptions> = {}) => {
  voice.say(text, { body: 'woman', ...options });
  await settle();
};

beforeEach(async () => {
  jest.useFakeTimers();
  speech.calls.length = 0;
  voice = createGymVoice(onSpeaking);
  await settle();
  jest.clearAllMocks();
});

afterEach(async () => {
  voice.dispose();
  await settle();
  jest.useRealTimers();
});

describe('lines', () => {
  test('each coach has their own voice, and the relaxing mode is slower, lower and quieter', async () => {
    await say('Hola, 3x10');
    expect(last().text).toBe('Hola, 3 por 10');
    expect(last().options).toEqual(expect.objectContaining({ voice: 'com.apple.voice.compact.es-ES.Monica', rate: 1, pitch: 1, volume: 1 }));
    await say('Hola', { body: 'man', soft: true });
    expect(last().options.voice).toContain('Jorge');
    expect(last().options.rate).toBeLessThan(1);
    expect(last().options.pitch).toBeLessThan(1);
    expect(last().options.volume).toBeLessThan(1);
  });

  test('the second coach with the same body does not sound like the first', async () => {
    await say('Hola');
    const { voice: first, pitch } = last().options;
    await say('Hola', { nth: 1 });
    expect(last().options.voice).toBe(first);
    expect(last().options.pitch).not.toBe(pitch);
  });

  test('a number interrupts an explanation, and each number the one before', async () => {
    const onDone = jest.fn();
    await say('Baja despacio.', { onDone });
    await say('5', { priority: 'count' });
    await say('4', { priority: 'count' });
    expect(said()).toEqual(['Baja despacio.', '5', '4']);
    expect(speech.stop).toHaveBeenCalledTimes(2);
    speech.calls[0]?.options.onStopped();
    expect(onDone).not.toHaveBeenCalled();
    expect(onSpeaking).not.toHaveBeenCalledWith(false);
  });

  test('a cheer never talks over a line: it is dropped, not kept for later', async () => {
    const onDone = jest.fn();
    await say('Baja despacio.');
    await say('Vamos bien', { priority: 'cheer', onDone });
    expect(onDone).toHaveBeenCalledTimes(1);
    last().options.onDone();
    await settle();
    expect(said()).toEqual(['Baja despacio.']);
  });

  test('onDone once when it ends; stop() tells nobody', async () => {
    const onDone = jest.fn();
    await say('Uno', { onDone });
    last().options.onDone();
    last().options.onStopped();
    expect(onDone).toHaveBeenCalledTimes(1);
    await say('Dos', { onDone });
    voice.stop();
    last().options.onStopped();
    await jest.advanceTimersByTimeAsync(60_000);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  test('muted: silence, at the same pace', async () => {
    const onDone = jest.fn();
    await say('Baja despacio y sube fuerte.', { onDone });
    voice.setMuted(true);
    last().options.onStopped();
    expect(speech.stop).toHaveBeenCalledTimes(1);
    expect(onDone).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(speechMs('Baja despacio y sube fuerte.'));
    expect(onDone).toHaveBeenCalledTimes(1);
    await say('Otra');
    expect(speech.calls).toHaveLength(1);
  });

  test('a call silences the synthesiser without a word: the session goes on', async () => {
    const onDone = jest.fn();
    await say('Baja despacio.', { onDone });
    last().options.onBoundary();
    await jest.advanceTimersByTimeAsync(4000);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  test('back from the background the line is said again, a number is not', async () => {
    const onDone = jest.fn();
    await say('Baja despacio.', { onDone });
    voice.sleep();
    speech.calls[0]?.options.onStopped();
    expect(onDone).not.toHaveBeenCalled();
    expect(session.setAudioSessionActiveIOS).toHaveBeenCalledWith(false, { notifyOthersOnDeactivation: true });
    voice.wake();
    await settle();
    expect(said()).toEqual(['Baja despacio.', 'Baja despacio.']);
    await say('3', { priority: 'count' });
    voice.sleep();
    voice.wake();
    await settle();
    expect(said()).toEqual(['Baja despacio.', 'Baja despacio.', '3']);
  });
});

describe('audio session', () => {
  test('the music stays down during the countdown and comes back after a silence', async () => {
    for (const number of ['5', '4', '3', '2', '1']) {
      await say(number, { priority: 'count' });
      last().options.onDone();
      await jest.advanceTimersByTimeAsync(1000);
    }
    expect(session.setAudioSessionActiveIOS).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(QUIET_MS);
    expect(session.setAudioSessionActiveIOS).toHaveBeenCalledTimes(1);
  });

  test('it is never deactivated while something of ours sounds, and at once when the session ends', async () => {
    const release = keepActive();
    await say('Uno');
    last().options.onDone();
    await jest.advanceTimersByTimeAsync(QUIET_MS * 2);
    voice.dispose();
    await settle();
    expect(session.setAudioSessionActiveIOS).not.toHaveBeenCalled();
    release();
    release();
    expect(session.setAudioSessionActiveIOS).toHaveBeenCalledTimes(1);
  });
});

describe('pickBodyVoice', () => {
  const voice = (name: string, language = 'es-ES', identifier = `com.apple.voice.compact.${language}.${name}`): VoiceLike => ({ name, language, identifier, quality: 'Default' });
  const eddy = voice('Eddy (español (España))', 'es-ES', 'com.apple.eloquence.es-ES.Eddy');

  test('Spain first, then any other Spanish of that body', () => {
    expect(pickBodyVoice([voice('Juan', 'es-MX'), voice('Jorge'), voice('Mónica')], 'man')).toEqual({ voice: voice('Jorge'), pitch: 1 });
    expect(pickBodyVoice([voice('Juan', 'es-MX'), voice('Mónica')], 'man')).toEqual({ voice: voice('Juan', 'es-MX'), pitch: 1 });
  });

  test('nobody of that body: the other one with another pitch, before a robotic voice', () => {
    const man = pickBodyVoice([voice('Mónica'), eddy], 'man');
    expect(man.voice?.name).toBe('Mónica');
    expect(man.pitch).toBeLessThan(1);
    expect(pickBodyVoice([voice('Jorge')], 'woman').pitch).toBeGreaterThan(1);
    expect(pickBodyVoice([eddy], 'man')).toEqual({ voice: eddy, pitch: 1 });
    expect(pickBodyVoice([], 'man')).toEqual({ voice: null, pitch: man.pitch });
  });

  test('two coaches of the same body never sound the same: another voice, or another pitch when there is only one', () => {
    const better = { ...voice('Mónica', 'es-ES', 'com.apple.voice.enhanced.es-ES.Monica'), quality: 'Enhanced' };
    const all = [better, voice('Mónica'), voice('Marisol')];
    expect(pickBodyVoice(all, 'woman', 0)).toEqual({ voice: better, pitch: 1 });
    expect(pickBodyVoice(all, 'woman', 1)).toEqual({ voice: voice('Marisol'), pitch: 1 });
    expect(pickBodyVoice(all, 'woman', 2)).toEqual({ voice: better, pitch: expect.any(Number) });
    for (const list of [all, [voice('Mónica')], [voice('Jorge')], []]) {
      const heard = [0, 1, 2, 3].map((nth) => pickBodyVoice(list, 'woman', nth)).map(({ voice: v, pitch }) => `${v?.name} ${pitch}`);
      expect(new Set(heard).size).toBe(4);
    }
  });
});
