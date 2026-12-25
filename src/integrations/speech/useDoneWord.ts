/**
 * «Hecha» without touching the phone, during a set of repetitions (docs/GYM.md §4).
 *
 * Off by default: `askDoneWordPermission()` when the athlete turns it on. Without permission or
 * recogniser nothing happens and the button is still there. The microphone closes before the coach
 * speaks (`onSpeechPlaying`) and opens again just after, so the coach is never taken for the athlete.
 *
 * Its audio category mixes with other apps, or their music would stop for good; and it plays
 * through A2DP only, or Bluetooth headphones would fall to telephone quality.
 */
import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from 'expo-speech-recognition';
import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { logger } from '@/lib/logger';

import { endDucking, isSpeechPlaying, keepActive, onSpeechPlaying } from './audioSession';

const WORDS = [
  'hech[oa]s?', 'list[oa]s?', 'ya', 'ya esta', '(?:ya )?esta (?:hech|list)[oa]', 'terminad[oa]s?', 'acabad[oa]s?', 'siguiente',
  'ya estoy', 'estoy list[oa]', 'he (?:terminado|acabado)', 'ya (?:he )?(?:terminado|acabado)', 'termine', 'acabe', 'ya (?:termine|acabe)', '(?:la|el) siguiente',
];
/** What people say just before: the count, or a filler. */
const BEFORE = [
  'vale', 'ok', 'okey', 'bueno', 'serie', 'pues', 'venga', 'perfecto', 'y', 'uno', 'una', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez',
  'once', 'doce', 'trece', 'catorce', 'quince', 'dieciseis', 'diecisiete', 'dieciocho', 'diecinueve', 'veinte', '\\d+',
];
const DONE = new RegExp(`^(?:(?:${BEFORE.join('|')}) )*(?:${WORDS.join('|')})(?: (?:${WORDS.join('|')}|vale|coach|gracias|serie|ejercicio))*$`);

function words(text: string): string[] {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

/** True when that is all they say: «ocho, nueve, diez, hecha» yes, «ya casi» or «¿lista?» no. */
export function saysDone(text: string): boolean {
  return !/[?¿]/.test(text) && DONE.test(words(text).join(' '));
}

/** A partial «ya» may be the start of «ya casi»: it counts once nothing follows it for this long. */
export const CONFIRM_MS = 700;
/** After this long without a new word, what was said before belongs to another sentence. */
const FORGET_MS = 1500;
/** Between the end of the coach's voice and the microphone: the room is still ringing. */
const RESUME_MS = 350;
/** Recognitions in a row that ended at once: give up and leave the button. */
const MAX_FAILURES = 4;
const FAILURE_MS = 1500;
/** If the `end` of the previous recognition never comes. */
const STUCK_MS = 2000;
const NO_WAY = ['not-allowed', 'service-not-allowed', 'language-not-supported'];

/** To call when the athlete turns the microphone on. False: denied, or this phone would send the voice to Apple's servers. */
export async function askDoneWordPermission(): Promise<boolean> {
  try {
    // Without it iOS ignores `requiresOnDeviceRecognition` in silence, and we promise that the voice stays on the phone.
    // Asked after the permission: before it, iOS may not know yet.
    if (!ExpoSpeechRecognitionModule.isRecognitionAvailable() || !(await ExpoSpeechRecognitionModule.requestPermissionsAsync()).granted) return false;
    return ExpoSpeechRecognitionModule.supportsOnDeviceRecognition();
  } catch (error) {
    logger.debug('done word: no permission', error);
    return false;
  }
}

function startListening(): void {
  ExpoSpeechRecognitionModule.start({
    lang: 'es-ES',
    interimResults: true,
    continuous: true,
    addsPunctuation: true,
    requiresOnDeviceRecognition: true,
    maxAlternatives: 1,
    iosTaskHint: 'confirmation',
    contextualStrings: ['hecha', 'hecho', 'lista', 'listo', 'ya está', 'terminado', 'siguiente'],
    iosCategory: { category: 'playAndRecord', categoryOptions: ['mixWithOthers', 'defaultToSpeaker', 'allowBluetoothA2DP'], mode: 'default' },
  });
}

/** From `start` to its `end` event, whoever asked: starting over a live recognition would mix up their events. */
let busy = false;
/** When the last recognition was told to close: its `end` may be on its way. */
let abortedAt = 0;

interface Listener {
  onStart(): void;
  onResult(isFinal: boolean, text: string): void;
  onError(code: string): void;
  onEnd(): void;
  dispose(): void;
}

/** Listens from now until the word is heard or `dispose()`. */
function listenForDone(onDone: () => void, onListening: (listening: boolean) => void, onUnavailable: () => void): Listener {
  /** This listener has a recognition going. */
  let open = false;
  let over = false;
  let failures = 0;
  let startedAt = 0;
  let release: (() => void) | null = null;
  let resume: ReturnType<typeof setTimeout> | null = null;
  let confirm: ReturnType<typeof setTimeout> | null = null;
  let forget: ReturnType<typeof setTimeout> | null = null;
  /** Words of this recognition that belong to earlier sentences (iOS 17 repeats them in every result). */
  let old = 0;

  const clear = () => {
    [resume, confirm, forget].forEach((timer) => timer && clearTimeout(timer));
    resume = confirm = forget = null;
  };

  const closed = () => {
    open = false;
    onListening(false);
    release?.();
    release = null;
  };

  const abort = () => {
    clear();
    if (!open) return;
    onListening(false);
    abortedAt = Date.now();
    try {
      ExpoSpeechRecognitionModule.abort();
    } catch (error) {
      logger.debug('done word: could not stop', error);
      closed();
    }
  };

  const start = async () => {
    if (over || open || isSpeechPlaying() || AppState.currentState === 'background') return;
    if (busy) {
      resume = setTimeout(() => {
        busy = false;
        void start();
      }, Math.max(0, abortedAt + STUCK_MS - Date.now()));
      return;
    }
    open = true;
    try {
      const granted = (await ExpoSpeechRecognitionModule.getPermissionsAsync()).granted && ExpoSpeechRecognitionModule.isRecognitionAvailable();
      // The coach may have started to speak meanwhile.
      if (!granted || over || isSpeechPlaying()) {
        open = false;
        if (!granted && !over) {
          over = true;
          onUnavailable();
        }
        return;
      }
      old = 0;
      startedAt = Date.now();
      endDucking();
      release = keepActive();
      busy = true;
      startListening();
    } catch (error) {
      logger.debug('done word: could not listen', error);
      over = true;
      busy = false;
      closed();
      onUnavailable();
    }
  };

  const later = () => {
    if (over) return;
    if (resume) clearTimeout(resume);
    resume = setTimeout(() => void start(), RESUME_MS);
  };

  const fire = () => {
    if (over) return;
    over = true;
    abort();
    onDone();
  };

  const unsubscribe = onSpeechPlaying(() => {
    if (!isSpeechPlaying()) {
      later();
      return;
    }
    const confirmed = confirm !== null;
    abort();
    // Not now: `onDone` may speak, and the voice is in the middle of starting another line.
    if (confirmed) setTimeout(fire, 0);
  });
  const subscription = AppState.addEventListener('change', (state) => {
    if (state === 'active') later();
    else if (state === 'background') abort();
  });
  if (!isSpeechPlaying()) void start();

  return {
    onStart: () => {
      if (open && !over && !isSpeechPlaying()) onListening(true);
    },
    onResult: (isFinal, text) => {
      if (!open || over || isSpeechPlaying()) return;
      const all = words(text);
      if (all.length < old) old = 0;
      // Punctuation matters («¿lista?»), so the text is only cut when there is something old in it.
      const fresh = old === 0 ? text : `${all.slice(old).join(' ')}${/\?\s*$/.test(text) ? '?' : ''}`;
      if (confirm) clearTimeout(confirm);
      if (forget) clearTimeout(forget);
      confirm = forget = null;
      if (saysDone(fresh)) {
        if (isFinal) fire();
        else confirm = setTimeout(fire, CONFIRM_MS);
        return;
      }
      if (isFinal) old = 0;
      else forget = setTimeout(() => (old = all.length), FORGET_MS);
    },
    onError: (code) => {
      if (!open || !NO_WAY.includes(code)) return;
      // Some of these come without an `end`.
      over = true;
      busy = false;
      clear();
      closed();
      onUnavailable();
    },
    onEnd: () => {
      busy = false;
      if (!open) {
        later();
        return;
      }
      const confirmed = confirm !== null;
      clear();
      closed();
      if (confirmed) {
        fire();
        return;
      }
      failures = Date.now() - startedAt < FAILURE_MS && !isSpeechPlaying() ? failures + 1 : 0;
      if (failures >= MAX_FAILURES) {
        over = true;
        onUnavailable();
      } else later();
    },
    dispose: () => {
      over = true;
      abort();
      // Its `end` may come when somebody else is listening already.
      release?.();
      release = null;
      unsubscribe();
      subscription.remove();
    },
  };
}

export interface DoneWordOptions {
  /** The athlete has the microphone on and is doing a set of repetitions. */
  active: boolean;
  /** At most once each time `active` turns true. */
  onDone: () => void;
  /** It gave up: this phone is not going to hear anything (dictation off, no Spanish on the device). */
  onUnavailable?: () => void;
}

/** Returns whether it is listening right now, for the microphone icon. */
export function useDoneWord({ active, onDone, onUnavailable }: DoneWordOptions): boolean {
  const [listening, setListening] = useState(false);
  const listener = useRef<Listener | null>(null);
  const callbacks = useRef({ onDone, onUnavailable });
  useEffect(() => {
    callbacks.current = { onDone, onUnavailable };
  }, [onDone, onUnavailable]);

  useEffect(() => {
    if (!active) return undefined;
    const created = listenForDone(() => callbacks.current.onDone(), setListening, () => callbacks.current.onUnavailable?.());
    listener.current = created;
    return () => {
      created.dispose();
      setListening(false);
    };
  }, [active]);

  useSpeechRecognitionEvent('start', () => listener.current?.onStart());
  useSpeechRecognitionEvent('result', (event) => listener.current?.onResult(event.isFinal, event.results[0]?.transcript ?? ''));
  useSpeechRecognitionEvent('error', (event) => listener.current?.onError(event.error));
  useSpeechRecognitionEvent('end', () => listener.current?.onEnd());
  return listening;
}
