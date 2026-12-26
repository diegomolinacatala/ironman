/**
 * What Hoy already asked on this device: the week whose ranking was seen, the last day each
 * injury was asked about and who was asked about sharing their heart rate. One shared copy (Hoy and Avisos read the same list), kept in AsyncStorage.
 */
import { useEffect, useSyncExternalStore } from 'react';

import type { ISODate, UUID } from '@/domain/types';
import { readJson, writeJson } from '@/lib/storage';

const KEY = 'rti.today.pendingFlags.v1';

export interface PendingFlags {
  /** Monday of the last league week the athlete saw or closed. */
  leagueSeen?: ISODate;
  /** Injury (life event) id → last day its follow-up was answered. */
  injuryAsked?: Record<UUID, ISODate>;
  /** Athletes already asked about sharing their heart rate, answered or closed. */
  heartAsked?: UUID[];
  /** The last message of the coach figure closed on Hoy (`buddy/cheer.ts`). */
  cheerSeen?: string;
  /** Last day «¿Una semana suave para volver?» was answered. */
  returnAnswered?: ISODate;
  /** Races whose mental preparation is done (`races/mindsetModel.ts` › `mindsetKey`) → the phrase chosen for them. */
  mindset?: Record<string, string>;
}

let flags: PendingFlags | null = null;
let loading = false;
const listeners = new Set<() => void>();

function publish(next: PendingFlags): void {
  flags = next;
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function setPendingFlags(patch: PendingFlags): void {
  const next = { ...flags, ...patch };
  publish(next);
  void writeJson(KEY, next);
}

/** Null until read from the device: nothing is asked before knowing what was already answered. */
export function usePendingFlags(): PendingFlags | null {
  useEffect(() => {
    if (flags !== null || loading) return;
    loading = true;
    void readJson<PendingFlags>(KEY, {}).then((stored) => publish({ ...stored, ...flags }));
  }, []);
  return useSyncExternalStore(subscribe, () => flags, () => flags);
}

/** Tests only. */
export function resetPendingFlags(value: PendingFlags | null = null): void {
  flags = value;
  loading = false;
}
