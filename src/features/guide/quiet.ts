/** What Hoy and the floating coach need to know of each other, for one of them to speak at a time. */
import { useEffect, useSyncExternalStore } from 'react';

interface Flags {
  /** Hoy has something else to ask (it always goes first), or gives the coach a place of its own. True until it says so. */
  quiet: boolean;
  /** The athlete pushed the coach aside: it says nothing anywhere. */
  aside: boolean;
}

let flags: Flags = { quiet: true, aside: false };
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function setFlag(key: keyof Flags, next: boolean): void {
  if (flags[key] === next) return;
  flags = { ...flags, [key]: next };
  listeners.forEach((l) => l());
}

export function useSayFlag(key: keyof Flags, next: boolean): void {
  useEffect(() => setFlag(key, next), [key, next]);
}

export function useFlag(key: keyof Flags): boolean {
  return useSyncExternalStore(
    subscribe,
    () => flags[key],
    () => flags[key],
  );
}
