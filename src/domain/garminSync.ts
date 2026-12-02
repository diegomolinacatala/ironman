/**
 * Where the Garmin connection stands, for the app (pure, unit-tested).
 *
 * 'error' means the last sync failed (Garmin down, a 504…) but the key still
 * works: it is still linked, keeps syncing on its own and offers «Sincronizar».
 * Only 'expired' (Garmin refused the key) needs a new key. Until 2026-12-02 an
 * 'error' stopped every automatic sync until the next night (see
 * memoria/sesiones/2026-12-02-garmin-sync-coach.md).
 */
import type { IntegrationStatus, ISODateTime } from './types';

export const GARMIN_PROVIDER = 'garmin_personal';
/** Hoy warns when Garmin has not synced for this long. */
export const GARMIN_NOTICE_STALE_MS = 6 * 60 * 60_000;

export function garminStatusOf(integrations: readonly IntegrationStatus[] | undefined): IntegrationStatus | undefined {
  return (integrations ?? []).find((i) => i.provider === GARMIN_PROVIDER);
}

/** The key is stored and valid: connected, or retrying after a failed sync. */
export function isGarminLinked(status: Pick<IntegrationStatus, 'state'> | null | undefined): boolean {
  return status?.state === 'connected' || status?.state === 'error';
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

function dayKey(d: Date): string {
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

/** "hoy a las 09:30", "ayer a las 21:10", "el 30 de noviembre a las 08:00" (device time). Null when unreadable. */
export function lastSyncLabel(lastSyncAt: ISODateTime, now: Date): string | null {
  const at = new Date(lastSyncAt);
  if (!Number.isFinite(at.getTime())) return null;
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const day = dayKey(at) === dayKey(now) ? 'hoy' : dayKey(at) === dayKey(yesterday) ? 'ayer' : `el ${at.getDate()} de ${MONTHS[at.getMonth()]}`;
  return `${day} a las ${pad(at.getHours())}:${pad(at.getMinutes())}`;
}

export interface GarminSyncNotice {
  /** failed: the last attempt failed; stale: no sync for GARMIN_NOTICE_STALE_MS. */
  kind: 'failed' | 'stale';
  text: string;
}

/**
 * The calm line on Hoy when Garmin data may be old: the last sync failed, or
 * it is older than 6 h. Null when Garmin is not linked or is fresh.
 */
export function garminSyncNotice(integrations: readonly IntegrationStatus[] | undefined, now: Date): GarminSyncNotice | null {
  const status = garminStatusOf(integrations);
  if (!status || !isGarminLinked(status)) return null;
  const label = status.lastSyncAt ? lastSyncLabel(status.lastSyncAt, now) : null;
  const since = label ? `La última sincronización con Garmin fue ${label}` : 'Garmin aún no se ha sincronizado';
  if (status.state === 'error') {
    return { kind: 'failed', text: `No hemos podido traer tus datos de Garmin. ${since}.` };
  }
  const last = status.lastSyncAt ? Date.parse(status.lastSyncAt) : Number.NaN;
  if (Number.isFinite(last) && now.getTime() - last < GARMIN_NOTICE_STALE_MS) return null;
  return { kind: 'stale', text: `${since}: puede que falten tus últimos entrenos.` };
}
