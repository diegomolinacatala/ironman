/**
 * Garmin before the coach answers: when the athlete talks about a session they
 * did, or a session of today should already be over and is still planned, the
 * coach refreshes Garmin first (metrics + activities, no activity files, at
 * most COACH_GARMIN_TIMEOUT_MS, inside the job deadline). Either way the
 * prompt gets when Garmin last synced, so the coach never says "no se ha
 * subido" about a session that is in Garmin Connect but not synced yet: it
 * says when the last sync was and how to sync (2026-12-02: a 11:52 swim still
 * "planned" at 19:04).
 */
import { DEFAULT_TZ, localParts, timeToMinutes } from '../dates.ts';
import type { GarminCredential } from '../garmin/credentials.ts';
import { isLinkedState, refreshGarmin } from '../garmin/refresh.ts';
import type { GarminRefresher, RefreshResult } from '../garmin/refresh.ts';
import type { Logger } from '../log.ts';
import { errorInfo } from '../log.ts';
import type { PlanningReader } from '../planning/store.ts';
import type { CoachRequest, ISODate, ISODateTime, ISOTime, IntegrationStatus, UUID, Workout } from '../types.ts';
import { withDeadline } from './deadline.ts';

/** The coach refreshes only when Garmin did not sync in the last 10 minutes. */
export const COACH_GARMIN_STALE_MS = 10 * 60_000;
/** Longest refresh: leaves the model call most of the job budget. */
export const COACH_GARMIN_TIMEOUT_MS = 20_000;

/** "He nadado", "acabo de correr", "¿qué tal me ha ido?", "no se ha subido", "la natación de hoy"… (accents optional). */
const DONE_RE = new RegExp(
  [
    String.raw`\bhe\s+(?:hecho|nadado|corrido|rodado|entrenado|terminado|acabado|completado|salido|montado|pedaleado|ido\s+a)\b`,
    String.raw`\bacabo\s+de\b`,
    // A trailing \b fails after an accented letter («nadé »): look ahead for a non-letter instead.
    String.raw`\b(?:nad[eé]|corr[ií]|rod[eé]|entren[eé]|pedale[eé]|termin[eé]|acab[eé])(?![a-záéíóúüñ])`,
    String.raw`\b(?:subido|subida|sincroniz\w*|no\s+(?:me\s+)?(?:aparece|sale)|no\s+lo\s+ves|no\s+la\s+ves)\b`,
    String.raw`\b(?:qu[eé]\s+tal|c[oó]mo)\s+(?:me\s+|te\s+)?(?:ha\s+)?(?:ido|salido|fue|ha\s+ido|ha\s+salido|lo\s+he\s+hecho)\b`,
    String.raw`\b(?:anali[cz]|valor|revis|comenta)\w*\s+(?:la|el|mi|lo|los|las)\b`,
    String.raw`\b(?:sesi[oó]n|entreno|entrenamiento|nataci[oó]n|piscina|rodaje|tirada|series|carrera|bici|rodillo)\s+de\s+(?:hoy|esta\s+ma[nñ]ana|esta\s+tarde|ayer)\b`,
  ].join('|'),
  'i',
);

/** True when the athlete talks about a session they already did. */
export function mentionsDoneSession(message: string | undefined): boolean {
  return Boolean(message && DONE_RE.test(message));
}

/** A session of `today` with a start time, still planned, that should have ended by `nowTime`. */
export function hasOverdueSession(workouts: readonly Workout[], today: ISODate, nowTime: ISOTime): boolean {
  const now = timeToMinutes(nowTime);
  return workouts.some((w) => {
    if (w.date !== today || w.status !== 'planned' || !w.startTime || w.sport === 'rest') return false;
    return timeToMinutes(w.startTime) + Math.max(0, w.durationMin) <= now;
  });
}

/** Refresh Garmin first: chat about a done session, or a session of today that should be over. «Tu contexto» never. */
export function wantsGarminRefresh(request: CoachRequest, todayWorkouts: readonly Workout[], local: { date: ISODate; time: ISOTime }): boolean {
  if (request.topic === 'context') return false;
  if (request.mode === 'chat' && mentionsDoneSession(request.message)) return true;
  return hasOverdueSession(todayWorkouts, local.date, local.time);
}

/** Where Garmin stands for this answer. */
export interface CoachGarminStatus {
  state: IntegrationStatus['state'];
  lastSyncAt: ISODateTime | null;
  /** What the refresh before answering did. */
  refresh: RefreshResult;
}

export interface CoachGarminDeps {
  /** Null/absent when Garmin is not configured on the server. */
  garmin?: GarminRefresher | null;
  reader: Pick<PlanningReader, 'getProfile' | 'listWorkouts'>;
  now: () => Date;
  logger: Logger;
  garminTimeoutMs?: number;
}

function statusOf(c: GarminCredential, refresh: RefreshResult): CoachGarminStatus {
  return { state: c.state, lastSyncAt: c.lastSyncAt, refresh };
}

/**
 * Refreshes Garmin when it matters and returns its status for the prompt.
 * Null when the athlete has no Garmin connection. Never throws; bounded by
 * `signal` (the job deadline) and COACH_GARMIN_TIMEOUT_MS.
 */
export async function syncGarminForCoach(deps: CoachGarminDeps, job: { userId: UUID; request: CoachRequest }, signal: AbortSignal): Promise<CoachGarminStatus | null> {
  if (!deps.garmin) return null;
  const garmin = deps.garmin;
  try {
    const credential = await withDeadline(garmin.getCredential(job.userId), signal);
    if (!credential || credential.state === 'disconnected') return null;
    if (!isLinkedState(credential.state)) return statusOf(credential, 'skipped');
    const profile = await withDeadline(deps.reader.getProfile(job.userId), signal);
    const local = localParts(deps.now(), profile?.timezone || DEFAULT_TZ);
    const today = await withDeadline(deps.reader.listWorkouts(job.userId, local.date, local.date), signal);
    if (!wantsGarminRefresh(job.request, today, local)) return statusOf(credential, 'skipped');
    const outcome = await refreshGarmin(garmin, job.userId, {
      credential,
      staleMs: COACH_GARMIN_STALE_MS,
      timeoutMs: deps.garminTimeoutMs ?? COACH_GARMIN_TIMEOUT_MS,
      now: deps.now,
      logger: deps.logger,
      options: { analyze: false },
      signal,
    });
    deps.logger.info('coach garmin refresh', { result: outcome.result });
    return statusOf(outcome.credential ?? credential, outcome.result);
  } catch (error) {
    deps.logger.warn('coach garmin status failed', errorInfo(error));
    return null;
  }
}

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

/** "hoy a las 09:30", "ayer a las 21:10", "el 30 de noviembre a las 08:00" in the athlete's time zone. */
export function lastSyncLabel(lastSyncAt: ISODateTime, tz: string, now: Date): string | null {
  const instant = new Date(lastSyncAt);
  if (!Number.isFinite(instant.getTime())) return null;
  const at = localParts(instant, tz);
  const today = localParts(now, tz).date;
  const yesterday = localParts(new Date(now.getTime() - 86_400_000), tz).date;
  const day = at.date === today ? 'hoy' : at.date === yesterday ? 'ayer' : `el ${Number(at.date.slice(8, 10))} de ${MONTHS[Number(at.date.slice(5, 7)) - 1]}`;
  return `${day} a las ${at.time}`;
}

/** The «Garmin» block of the coach prompt. */
export function garminPromptView(status: CoachGarminStatus, tz: string, now: Date): Record<string, unknown> {
  return {
    lastSync: status.lastSyncAt ? lastSyncLabel(status.lastSyncAt, tz, now) : null,
    refreshedNow: status.refresh === 'synced',
    lastAttemptFailed: status.state === 'error' || status.refresh === 'failed',
    keyExpired: status.state === 'expired',
  };
}
