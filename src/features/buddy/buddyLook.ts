/**
 * The athlete's chosen look for the coach figure (name, body, hair, clothes), remembered on the device.
 * Same shape as `ui/appearance.ts`: one in-memory value, so the picker and the floating figure
 * change together.
 */
// shortcut: stored per device (AsyncStorage), so a new phone starts with the default look;
// move it to `profiles` if the figure must follow the account or be shown to friends.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

import { DEFAULT_LOOK, parseBuddyLook, type BuddyLook } from './lookModel';

export const BUDDY_LOOK_STORAGE_KEY = 'rti.coachBuddy.look.v1';

let current: BuddyLook = DEFAULT_LOOK;
/** True once the athlete picked a look in this session: a late startup read must not undo it. */
let chosenThisSession = false;
const listeners = new Set<() => void>();

function emit(): void {
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const getBuddyLook = (): BuddyLook => current;

/** Sets (and persists) the look. A storage failure keeps the choice until the app closes. */
export function setBuddyLook(look: BuddyLook): void {
  current = look;
  chosenThisSession = true;
  emit();
  AsyncStorage.setItem(BUDDY_LOOK_STORAGE_KEY, JSON.stringify(look)).catch(() => undefined);
}

export async function loadBuddyLook(): Promise<void> {
  try {
    const stored = parseBuddyLook(await AsyncStorage.getItem(BUDDY_LOOK_STORAGE_KEY));
    if (chosenThisSession) return;
    current = stored;
    emit();
  } catch {
    // Keep the default look.
  }
}

export function useBuddyLook(): BuddyLook {
  return useSyncExternalStore(subscribe, getBuddyLook, getBuddyLook);
}

/** Test helper: back to the default without touching storage. */
export function resetBuddyLookForTests(): void {
  current = DEFAULT_LOOK;
  chosenThisSession = false;
  emit();
}
