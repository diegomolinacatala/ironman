/**
 * The coach's voice in a guided session (docs/GYM.md §4): always the phone's own voice, which is
 * free, works without coverage and is on time for a countdown.
 *
 * There is no queue. A line replaces what is being said when it matters as much or more, and is
 * dropped otherwise, so nothing is ever said late.
 */
import * as Speech from 'expo-speech';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { logger } from '@/lib/logger';

import { holdPlayback, prepareSpeechPlayback, releasePlaybackNow, releaseSpeechPlayback } from './audioSession';
import { toSpokenText } from './speechText';
import { silenceSpeaker, SPEECH_RATE } from './useSpeaker';
import { pickBodyVoice, type BodyVoice, type VoiceBody, type VoiceLike } from './voices';

const PRIORITY = { cheer: 0, line: 1, count: 2 } as const;

export interface SayOptions {
  /** Whose voice: the body of the coach who speaks. */
  body: VoiceBody;
  /** Coaches with that body before this one: each sounds different. */
  nth?: number;
  /** Relaxing mode: slower, lower and quieter. */
  soft?: boolean;
  /** `cheer` never interrupts anything but another cheer; `line` (default) explains; `count` always goes first. */
  priority?: keyof typeof PRIORITY;
  /**
   * Once, when the line has been said. Muted: after the time it would have taken. Dropped or
   * impossible to say: right away. Never after `stop()` or when another line takes its place.
   */
  onDone?: () => void;
}

export interface GymVoice {
  speaking: boolean;
  muted: boolean;
  setMuted(muted: boolean): void;
  say(text: string, options: SayOptions): void;
  stop(): void;
}

type Voices = (body: VoiceBody, nth: number) => BodyVoice<VoiceLike>;

const FALLBACK_LANGUAGE = 'es-ES';
const SOFT = { rate: 0.82, pitch: 0.93, volume: 0.7 };
/** A number that could not start by then is no longer the right one. */
const LATE_MS = 500;
/** A call or Siri silences the synthesiser without telling us: no news for this long and the line is over. */
const STALL_MS = 3500;

/** How long a line takes, more or less. */
export function speechMs(text: string, soft = false): number {
  return Math.round((500 + text.length * 68) / (soft ? SOFT.rate : 1));
}

async function loadVoices(): Promise<Voices> {
  const list = await Speech.getAvailableVoicesAsync().catch((error: unknown) => {
    logger.warn('speech: could not list voices', error);
    return [];
  });
  const picked = new Map<string, BodyVoice<VoiceLike>>();
  return (body, nth) => {
    const key = `${body} ${nth}`;
    const voice = picked.get(key) ?? pickBodyVoice<VoiceLike>(list, body, nth);
    picked.set(key, voice);
    return voice;
  };
}

interface Line {
  priority: number;
  options: SayOptions;
  text: string;
}

export interface VoiceEngine {
  say(text: string, options: SayOptions): void;
  stop(): void;
  setMuted(muted: boolean): void;
  /** The app leaves the screen: silence. */
  sleep(): void;
  /** It is back: the line that was cut is said again (a number is not). */
  wake(): void;
  /** Silences it and gives the audio back. */
  dispose(): void;
}

/** Outside React so that a number does not wait for a render. */
export function createGymVoice(onSpeaking: (speaking: boolean) => void): VoiceEngine {
  const releaseHold = holdPlayback();
  // Whatever the coach was reading in another screen stops first.
  const ready = silenceSpeaker()
    .catch(() => undefined)
    .then(loadVoices);
  let current: Line | null = null;
  let muted = false;
  /** What the synthesiser is saying; 0 = nothing. Events of an older one arrive late and are ignored. */
  let sounding = 0;
  let count = 0;
  let asleep = false;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const arm = (line: Line, ms: number, then: () => void) => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      if (current === line) then();
    }, ms);
  };

  /** Ends whatever is being said, without telling who asked for it. */
  const silence = (): Promise<void> => {
    if (timer) clearTimeout(timer);
    timer = null;
    current = null;
    if (sounding === 0) return Promise.resolve();
    sounding = 0;
    return Speech.stop().catch((error: unknown) => logger.debug('speech: stop failed', error));
  };

  const finish = (line: Line) => {
    if (current !== line) return;
    if (timer) clearTimeout(timer);
    timer = null;
    current = null;
    sounding = 0;
    onSpeaking(false);
    releaseSpeechPlayback();
    line.options.onDone?.();
  };

  const giveUp = (line: Line) => {
    void silence();
    current = line;
    finish(line);
  };

  const pretend = (line: Line) => arm(line, speechMs(line.text, line.options.soft), () => finish(line));

  const start = (line: Line, voices: Voices) => {
    const { body, nth = 0, soft } = line.options;
    const { voice, pitch } = voices(body, nth);
    count += 1;
    const id = count;
    sounding = id;
    const over = () => {
      if (sounding === id) finish(line);
    };
    onSpeaking(true);
    prepareSpeechPlayback();
    arm(line, 3000 + 2 * speechMs(line.text, soft), () => giveUp(line));
    Speech.speak(line.text, {
      language: voice?.language ?? FALLBACK_LANGUAGE,
      voice: voice?.identifier,
      rate: SPEECH_RATE * (soft ? SOFT.rate : 1),
      pitch: pitch * (soft ? SOFT.pitch : 1),
      volume: soft ? SOFT.volume : 1,
      // This voice reports its words, so silence is noticed much sooner.
      onBoundary: () => {
        if (sounding === id) arm(line, STALL_MS, () => giveUp(line));
      },
      onDone: over,
      onStopped: over,
      onError: (error: Error) => {
        logger.warn('speech: could not speak', error);
        over();
      },
    });
  };

  return {
    say: (raw, options) => {
      const text = toSpokenText(raw);
      const line: Line = { priority: PRIORITY[options.priority ?? 'line'], options, text };
      if (!text || (current && current.priority > line.priority)) {
        options.onDone?.();
        return;
      }
      void silence();
      current = line;
      if (muted) {
        pretend(line);
        return;
      }
      const asked = Date.now();
      void ready.then((voices) => {
        if (current !== line || muted || asleep) return;
        if (options.priority === 'count' && Date.now() - asked > LATE_MS) finish(line);
        else start(line, voices);
      });
    },
    stop: () => {
      if (!current) return;
      onSpeaking(false);
      void silence().then(() => {
        if (!current) releaseSpeechPlayback();
      });
    },
    setMuted: (next) => {
      muted = next;
      const line = current;
      if (!next || !line) return;
      onSpeaking(false);
      void silence().then(() => {
        if (sounding === 0) releaseSpeechPlayback();
      });
      current = line;
      pretend(line);
    },
    sleep: () => {
      asleep = true;
      const line = current;
      onSpeaking(false);
      void silence();
      current = line;
      releasePlaybackNow();
    },
    wake: () => {
      if (!asleep) return;
      asleep = false;
      const line = current;
      if (!line) return;
      if (line.options.priority === 'count') finish(line);
      else if (muted) pretend(line);
      else void ready.then((voices) => {
        if (current === line && sounding === 0 && !asleep) start(line, voices);
      });
    },
    dispose: () => {
      const wasSounding = sounding !== 0;
      void silence().then(() => {
        if (wasSounding) releaseSpeechPlayback();
        releaseHold();
      });
    },
  };
}

/** One per guided session, for its whole length: it also holds the audio (`holdPlayback`). Call it before the effects that speak. */
export function useGymVoice(): GymVoice {
  const [speaking, setSpeaking] = useState(false);
  const [muted, setMutedState] = useState(false);
  const engine = useRef<VoiceEngine | null>(null);

  useEffect(() => {
    const created = createGymVoice(setSpeaking);
    engine.current = created;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'background') created.sleep();
      else if (state === 'active') created.wake();
    });
    return () => {
      engine.current = null;
      subscription.remove();
      created.dispose();
    };
  }, []);

  const say = useCallback((text: string, options: SayOptions) => engine.current?.say(text, options), []);
  const stop = useCallback(() => engine.current?.stop(), []);
  const setMuted = useCallback((next: boolean) => {
    setMutedState(next);
    engine.current?.setMuted(next);
  }, []);
  return { speaking, muted, setMuted, say, stop };
}
