/** Sound of the relaxing mode: fades, under the coach's voice, and the audio it leaves behind. */
import { afterEach, beforeEach, expect, jest, test } from '@jest/globals';

import { createAmbience, FADE_IN_MS, FADE_OUT_MS, UNDER_VOICE, type Ambience } from '../audio/ambience';
import { prepareSpeechPlayback, releaseSpeechPlayback } from '../speech/audioSession';

interface FakePlayer {
  source: unknown;
  playing: boolean;
  loop: boolean;
  volume: number;
  remove: jest.Mock;
}

jest.mock('expo-audio', () => {
  const players: unknown[] = [];
  return {
    players,
    createAudioPlayer: (source: unknown) => {
      const player = { source, playing: false, loop: false, volume: 1, play: () => void (player.playing = true), pause: () => void (player.playing = false), remove: jest.fn() };
      players.push(player);
      return player;
    },
    setAudioModeAsync: jest.fn(async () => undefined),
    setIsAudioActiveAsync: jest.fn(async () => undefined),
  };
});
jest.mock('expo-speech-recognition', () => ({
  ExpoSpeechRecognitionModule: { setCategoryIOS: jest.fn(), setAudioSessionActiveIOS: jest.fn() },
}));

const audio = jest.requireMock<{ players: FakePlayer[]; setIsAudioActiveAsync: jest.Mock }>('expo-audio');
const { ExpoSpeechRecognitionModule: session } = jest.requireMock<{ ExpoSpeechRecognitionModule: { setAudioSessionActiveIOS: jest.Mock } }>('expo-speech-recognition');
const wait = (ms: number) => jest.advanceTimersByTimeAsync(ms);

let ambience: Ambience;
beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  audio.players.length = 0;
  ambience = createAmbience();
});
afterEach(async () => {
  await wait(5000);
  jest.useRealTimers();
});

test('music and water together, on a loop, from silence up to the volume', async () => {
  ambience.set({ nature: 'water', music: true, volume: 0.8 });
  await wait(100);
  expect(audio.players).toHaveLength(2);
  expect(audio.players.every((player) => player.loop && player.playing && player.volume < 0.1)).toBe(true);
  await wait(FADE_IN_MS);
  expect(audio.players.map((player) => player.volume)).toEqual([0.8, 0.8]);
  ambience.dispose();
});

test('goes down while the coach speaks and up again', async () => {
  ambience.set({ nature: null, music: true, volume: 1 });
  await wait(FADE_IN_MS + 200);
  prepareSpeechPlayback();
  await wait(FADE_OUT_MS);
  expect(audio.players[0]?.volume).toBeCloseTo(UNDER_VOICE);
  releaseSpeechPlayback();
  await wait(FADE_IN_MS);
  expect(audio.players[0]?.volume).toBe(1);
  expect(session.setAudioSessionActiveIOS).not.toHaveBeenCalled();
  ambience.dispose();
});

test('changing the sound crosses them over; after a call it plays on', async () => {
  ambience.set({ nature: 'water', music: false, volume: 1 });
  await wait(FADE_IN_MS + 200);
  ambience.set({ nature: 'rain', music: false, volume: 1 });
  await wait(FADE_IN_MS + 200);
  const [water, rain] = audio.players;
  expect([water?.playing, rain?.playing]).toEqual([false, true]);
  if (rain) rain.playing = false;
  ambience.wake();
  await wait(0);
  expect([water?.playing, rain?.playing]).toEqual([false, true]);
  ambience.dispose();
});

test('leaving fades out, frees the players and gives the audio back once', async () => {
  ambience.set({ nature: 'water', music: true, volume: 1 });
  await wait(FADE_IN_MS + 200);
  audio.setIsAudioActiveAsync.mockClear();
  ambience.dispose();
  await wait(FADE_OUT_MS / 2);
  expect(audio.players[0]?.playing).toBe(true);
  await wait(FADE_OUT_MS);
  expect(audio.players.every((player) => player.remove.mock.calls.length === 1)).toBe(true);
  expect(audio.setIsAudioActiveAsync.mock.calls).toEqual([[false]]);
  expect(session.setAudioSessionActiveIOS).toHaveBeenCalledTimes(1);
});

test('one that leaves does not switch off the next, and one never used touches nothing', async () => {
  ambience.set({ nature: 'water', music: false, volume: 1 });
  await wait(FADE_IN_MS + 200);
  ambience.dispose();
  const next = createAmbience();
  next.set({ nature: 'rain', music: false, volume: 1 });
  await wait(FADE_IN_MS);
  expect(audio.setIsAudioActiveAsync).not.toHaveBeenCalledWith(false);
  expect(audio.players[1]?.playing).toBe(true);
  next.dispose();
  await wait(FADE_IN_MS);
  audio.setIsAudioActiveAsync.mockClear();
  createAmbience().dispose();
  await wait(1000);
  expect(audio.setIsAudioActiveAsync).not.toHaveBeenCalled();
});
