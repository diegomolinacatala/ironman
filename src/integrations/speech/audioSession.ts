/**
 * iOS audio session for text-to-speech.
 *
 * expo-speech uses the app's shared AVAudioSession. Left alone it is either the default
 * `soloAmbient` (silenced by the ring/silent switch) or, right after dictation,
 * expo-speech-recognition's `playAndRecord` + `measurement`. The briefing is something the
 * user explicitly asked to hear, so before speaking we switch to `playback` / `spokenAudio`
 * (plays with the silent switch on, ducks music) and deactivate it afterwards so other
 * audio comes back. expo-speech-recognition sets its own category every time it starts.
 *
 * Other apps' music only comes back up when the session is deactivated, and that also cuts any
 * sound of ours. So a guided gym session holds it (`holdPlayback`): the music stays down between
 * the numbers of a countdown and comes back after `QUIET_MS` of silence. And while something of
 * ours keeps sounding or listening (`keepActive`), nobody deactivates it.
 */
import { ExpoSpeechRecognitionModule } from 'expo-speech-recognition';
import { Platform } from 'react-native';

import { logger } from '@/lib/logger';

/** Longer than the silence between «10» and «5» of a countdown. */
export const QUIET_MS = 5000;

let holds = 0;
let users = 0;
let quiet: ReturnType<typeof setTimeout> | null = null;
let speaking = false;
const listeners = new Set<() => void>();

function setSpeaking(next: boolean): void {
  if (next === speaking) return;
  speaking = next;
  listeners.forEach((listener) => listener());
}

/** Whether the coach is speaking (any voice). */
export function isSpeechPlaying(): boolean {
  return speaking;
}

/** Called just before the coach starts to speak and just after. */
export function onSpeechPlaying(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

function clearQuiet(): void {
  if (quiet) clearTimeout(quiet);
  quiet = null;
}

/** Sounds with the silent switch on, and lowers other apps instead of stopping them. */
export function setPlaybackCategory(): void {
  if (Platform.OS !== 'ios') return;
  try {
    ExpoSpeechRecognitionModule.setCategoryIOS({
      category: 'playback',
      categoryOptions: ['duckOthers'],
      mode: 'spokenAudio',
    });
  } catch (error) {
    logger.warn('speech: could not set the playback audio session', error);
  }
}

function deactivate(): void {
  clearQuiet();
  if (Platform.OS !== 'ios') return;
  try {
    ExpoSpeechRecognitionModule.setAudioSessionActiveIOS(false, { notifyOthersOnDeactivation: true });
  } catch (error) {
    // Throws while other I/O is still running (e.g. dictation started meanwhile): harmless.
    logger.debug('speech: audio session still busy', error);
  }
}

/** Lets the session go as soon as nobody needs it. */
function settle(): void {
  clearQuiet();
  if (users > 0 || speaking) return;
  if (holds > 0) quiet = setTimeout(deactivate, QUIET_MS);
  else deactivate();
}

export function prepareSpeechPlayback(): void {
  clearQuiet();
  // Before touching the session: whoever has the microphone open closes it now.
  setSpeaking(true);
  setPlaybackCategory();
}

export function releaseSpeechPlayback(): void {
  setSpeaking(false);
  settle();
}

/** The app goes to the background: other apps get their volume back now, whatever we were doing. */
export function releasePlaybackNow(): void {
  setSpeaking(false);
  deactivate();
}

function counted(change: (by: 1 | -1) => void): () => void {
  let held = true;
  change(1);
  return () => {
    if (!held) return;
    held = false;
    change(-1);
    settle();
  };
}

/** Held for the length of a guided session. Returns its release. */
export function holdPlayback(): () => void {
  return counted((by) => (holds += by));
}

/** Something of ours keeps sounding or listening: nobody deactivates the session. Returns its release. */
export function keepActive(): () => void {
  clearQuiet();
  return counted((by) => (users += by));
}

/** Before opening the microphone: the music that went down for the coach comes back up first. */
export function endDucking(): void {
  if (users === 0) deactivate();
}
