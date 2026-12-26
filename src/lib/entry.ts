/**
 * One thing at most opens by itself each time the app is entered (launch, or back from the background):
 * whoever claims the entry first. The rest wait for the next one, so nobody has to close two in a row.
 */
import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

let entry = 1;
let claimed = 0;
let stop: (() => void) | null = null;
const listeners = new Set<() => void>();

function watch(): () => void {
  let left = false;
  const sub = AppState.addEventListener('change', (state) => {
    if (state === 'background') left = true;
    if (state !== 'active' || !left) return;
    left = false;
    entry += 1;
    listeners.forEach((l) => l());
  });
  return () => sub.remove();
}

function subscribe(listener: () => void): () => void {
  if (listeners.size === 0) stop = watch();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) stop?.();
  };
}

/** The current entry: a new number every time the app is entered again. */
export function useEntry(): number {
  return useSyncExternalStore(subscribe, () => entry, () => entry);
}

/** True for the first one that asks in this entry. */
export function claimEntry(): boolean {
  if (claimed === entry) return false;
  claimed = entry;
  return true;
}
