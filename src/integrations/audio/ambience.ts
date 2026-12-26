/**
 * Sound of the relaxing mode (docs/GYM.md §4): water or rain, and soft music, on a loop. The files
 * come from `scripts/gym/sounds.mjs`, all at the same loudness.
 *
 * It fades in and out, goes down by itself while the coach speaks and never plays in the background.
 * While it sounds, the audio session stays active, so music from other apps stays low.
 */
import { createAudioPlayer, setAudioModeAsync, setIsAudioActiveAsync, type AudioPlayer } from 'expo-audio';
import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';

import { logger } from '@/lib/logger';

import { isSpeechPlaying, keepActive, onSpeechPlaying, setPlaybackCategory } from '../speech/audioSession';

export type NatureSound = 'water' | 'rain';

export interface AmbienceMix {
  /** One nature sound, alone or with the music. */
  nature: NatureSound | null;
  music: boolean;
  /** 0..1. */
  volume: number;
}

type Sound = NatureSound | 'music';

const FILES: Record<Sound, number> = {
  water: require('@/assets/sounds/water.m4a') as number,
  rain: require('@/assets/sounds/rain.m4a') as number,
  music: require('@/assets/sounds/music.m4a') as number,
};
const SOUNDS = Object.keys(FILES) as Sound[];

/** Share of the volume left while the coach speaks. */
export const UNDER_VOICE = 0.35;
const TICK_MS = 50;
/** From silence to full volume, and back. */
export const FADE_IN_MS = 2500;
export const FADE_OUT_MS = 900;

interface Channel {
  player: AudioPlayer;
  volume: number;
}

export interface Ambience {
  set(mix: AmbienceMix): void;
  /** The app is back in front (or a call ended): play on what should be sounding. */
  wake(): void;
  /** Fades out and lets the audio go. */
  dispose(): void;
}

/** Ambiences not disposed yet: one that is leaving must not switch off the audio of the next. */
let alive = 0;

async function openAudio(): Promise<void> {
  try {
    await setAudioModeAsync({ playsInSilentMode: true, interruptionMode: 'mixWithOthers', allowsRecording: false, shouldPlayInBackground: false });
    // «mixWithOthers» above is for its handling of calls; this is the category we want: other apps go down.
    setPlaybackCategory();
    // The natural voice leaves expo-audio switched off when it ends (neuralSpeech.ts).
    await setIsAudioActiveAsync(true);
  } catch (error) {
    logger.debug('ambience: could not open the audio', error);
  }
}

export function createAmbience(): Ambience {
  const channels = new Map<Sound, Channel>();
  let mix: AmbienceMix = { nature: null, music: false, volume: 0 };
  let release: (() => void) | null = null;
  let opening: Promise<void> | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;
  let leaving = false;
  let closed = false;

  const target = (sound: Sound): number => {
    const on = !leaving && (sound === 'music' ? mix.music : mix.nature === sound);
    return on ? Math.max(0, Math.min(1, mix.volume)) * (isSpeechPlaying() ? UNDER_VOICE : 1) : 0;
  };
  const silent = () => SOUNDS.every((sound) => target(sound) === 0);

  const close = () => {
    closed = true;
    unsubscribe();
    channels.forEach(({ player }) => player.remove());
    channels.clear();
    alive -= 1;
    // Also cancels expo-audio's own delayed deactivation, which would cut whoever sounds next.
    void opening
      ?.then(() => (alive === 0 ? setIsAudioActiveAsync(false) : undefined))
      .catch((error: unknown) => logger.debug('ambience: could not close the audio', error));
  };

  const tick = () => {
    let moving = false;
    channels.forEach((channel, sound) => {
      const goal = target(sound);
      if (channel.volume === goal) return;
      const next = channel.volume + (goal > channel.volume ? TICK_MS / FADE_IN_MS : -TICK_MS / FADE_OUT_MS);
      channel.volume = goal > channel.volume ? Math.min(goal, next) : Math.max(goal, next);
      channel.player.volume = channel.volume;
      if (channel.volume === 0) channel.player.pause();
      else if (channel.volume !== goal) moving = true;
    });
    if (moving) return;
    if (timer) clearInterval(timer);
    timer = null;
    if (!silent()) return;
    if (leaving && !closed) close();
    release?.();
    release = null;
  };

  const channelOf = (sound: Sound): Channel => {
    const known = channels.get(sound);
    if (known) return known;
    const player = createAudioPlayer(FILES[sound], { keepAudioSessionActive: true, updateInterval: 10_000 });
    player.loop = true;
    player.volume = 0;
    const channel = { player, volume: 0 };
    channels.set(sound, channel);
    return channel;
  };

  const sync = async () => {
    if (!silent()) {
      if (!release) {
        release = keepActive();
        opening = openAudio();
      }
      await opening;
      for (const sound of SOUNDS) {
        if (target(sound) === 0) continue;
        const { player } = channelOf(sound);
        // Also plays on after a call, which stops it without telling us.
        if (!player.playing) player.play();
      }
    }
    if (!closed) timer ??= setInterval(tick, TICK_MS);
  };

  const run = () => void sync().catch((error: unknown) => logger.warn('ambience: could not play', error));
  const unsubscribe = onSpeechPlaying(run);
  alive += 1;

  return {
    set: (next) => {
      mix = next;
      run();
    },
    wake: () => {
      if (silent()) return;
      opening = openAudio();
      run();
    },
    dispose: () => {
      leaving = true;
      run();
    },
  };
}

/** Plays `mix` while the screen is mounted; `nature: null, music: false` fades it out (also for a pause). */
export function useAmbience({ nature, music, volume }: AmbienceMix): void {
  const ambience = useRef<Ambience | null>(null);

  useEffect(() => {
    const created = createAmbience();
    ambience.current = created;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') created.wake();
    });
    return () => {
      ambience.current = null;
      subscription.remove();
      created.dispose();
    };
  }, []);

  useEffect(() => ambience.current?.set({ nature, music, volume }), [nature, music, volume]);
}
