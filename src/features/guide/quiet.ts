/** Whether Hoy has something else to ask: it always goes before the guide, which speaks from the floating coach. */
import { useEffect, useSyncExternalStore } from 'react';

let quiet = true;
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function setQuiet(next: boolean): void {
  if (quiet === next) return;
  quiet = next;
  listeners.forEach((l) => l());
}

/** Hoy says it; the guide says nothing before knowing. */
export function useSayQuiet(next: boolean): void {
  useEffect(() => setQuiet(next), [next]);
}

export function useQuiet(): boolean {
  return useSyncExternalStore(subscribe, () => quiet, () => quiet);
}
