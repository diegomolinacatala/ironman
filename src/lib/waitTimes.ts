/**
 * How long the app's slow jobs take on this phone (rule 10, docs/DESIGN.md §10).
 *
 * The last few durations of each job are kept on the device and their median is the estimate, so
 * «Quedan unos 12 s» comes from what really happened here and not from a made-up number. Until a
 * job has run once, a default is used. Nothing leaves the phone.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState, useSyncExternalStore } from 'react';

import { logger } from './logger';

export const WAIT_STORAGE_KEY = 'roadto.waits.v1';

export type WaitJob = 'briefing' | 'coach' | 'meal' | 'plan' | 'planImport';

/** First estimates, in ms: typical times of the free AI worker (docs/COACH.md). */
export const DEFAULT_WAIT_MS: Readonly<Record<WaitJob, number>> = {
  briefing: 20_000,
  coach: 20_000,
  meal: 12_000,
  plan: 25_000,
  planImport: 20_000,
};

const JOBS = Object.keys(DEFAULT_WAIT_MS) as WaitJob[];
/** Durations remembered per job. */
export const KEPT_SAMPLES = 5;
/** Shorter ones are cached or cancelled answers: they would promise too much. */
const MIN_SAMPLE_MS = 500;
const MAX_SAMPLE_MS = 180_000;

type Samples = Readonly<Partial<Record<WaitJob, readonly number[]>>>;

let samples: Samples = {};
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();

function isSample(value: unknown): value is number {
  return typeof value === 'number' && value >= MIN_SAMPLE_MS && value <= MAX_SAMPLE_MS;
}

/** Parses the stored map; anything malformed is ignored. */
export function parseWaits(raw: string | null): Samples {
  if (!raw) return {};
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
    const record = value as Record<string, unknown>;
    return Object.fromEntries(
      JOBS.flatMap((job) => {
        const list = record[job];
        const valid = Array.isArray(list) ? list.filter(isSample).slice(-KEPT_SAMPLES) : [];
        return valid.length > 0 ? [[job, valid]] : [];
      }),
    );
  } catch {
    return {};
  }
}

function emit(): void {
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Loads the remembered times (idempotent; a failure only means using the defaults). */
export function loadWaits(): Promise<void> {
  loading ??= AsyncStorage.getItem(WAIT_STORAGE_KEY)
    .then((raw) => {
      // Times measured before the read finished are newer than the stored ones.
      samples = { ...parseWaits(raw), ...samples };
      emit();
    })
    .catch(() => undefined);
  return loading;
}

/** Median of the last times on this phone, or the default. */
export function waitEstimate(job: WaitJob): number {
  const list = [...(samples[job] ?? [])].sort((a, b) => a - b);
  return list[Math.floor(list.length / 2)] ?? DEFAULT_WAIT_MS[job];
}

export function recordWait(job: WaitJob, ms: number): void {
  if (!isSample(ms)) return;
  samples = { ...samples, [job]: [...(samples[job] ?? []), ms].slice(-KEPT_SAMPLES) };
  emit();
  // After reading what was stored: writing first would forget the other jobs.
  void loadWaits()
    .then(() => AsyncStorage.setItem(WAIT_STORAGE_KEY, JSON.stringify(samples)))
    .catch((error: unknown) => logger.warn('wait times: save failed', error));
}

/** Runs `task` and remembers how long it took; a failure is not a time to promise. */
export async function measureWait<T>(job: WaitJob, task: () => Promise<T>, now: () => number = Date.now): Promise<T> {
  const start = now();
  const result = await task();
  recordWait(job, now() - start);
  return result;
}

/** Test helper: forget everything in memory. */
export function resetWaits(): void {
  samples = {};
  loading = null;
  emit();
}

export interface WaitProgress {
  /** 0–1; never reaches 1 on its own: only the result finishes the bar. */
  fraction: number;
  /** «Quedan unos 12 s», «Casi está» or «Está tardando más de lo normal». */
  text: string;
}

/** The bar waits here when the job takes longer than it usually does. */
export const MAX_FRACTION = 0.95;
/** Twice the usual time: say it. */
const LATE_FACTOR = 2;
const ROUND_FROM_S = 10;
const ROUND_STEP_S = 5;

/** Seconds left as a person would say them: 5 by 5 above 10. */
function roundSeconds(seconds: number): number {
  return seconds > ROUND_FROM_S ? Math.ceil(seconds / ROUND_STEP_S) * ROUND_STEP_S : seconds;
}

export function waitProgress(elapsedMs: number, estimateMs: number): WaitProgress {
  const fraction = Math.min(MAX_FRACTION, Math.max(0, elapsedMs / estimateMs));
  const left = Math.ceil((estimateMs - elapsedMs) / 1000);
  if (left > 1) return { fraction, text: `Quedan unos ${roundSeconds(left)} s` };
  return { fraction, text: elapsedMs >= estimateMs * LATE_FACTOR ? 'Está tardando más de lo normal' : 'Casi está' };
}

const TICK_MS = 1000;

/** Progress of a job (or `runs` of them in a row) that started when the component mounted, updated every second. */
export function useWaitProgress(job: WaitJob, runs = 1): WaitProgress {
  const estimate = useSyncExternalStore(subscribe, () => waitEstimate(job), () => DEFAULT_WAIT_MS[job]);
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    void loadWaits();
    const start = Date.now();
    const timer = setInterval(() => setElapsed(Date.now() - start), TICK_MS);
    return () => clearInterval(timer);
  }, []);
  return waitProgress(elapsed, estimate * runs);
}
