/** Tú › Reloj: what the athlete's watch account holds of today and tomorrow, in words (pure). */
import { formatDayLabel } from '@/domain/dates';
import { sportLabel } from '@/domain/labels';
import type { ISODate, WatchDelivery, WatchProvider, WatchSession } from '@/domain/types';

import { formatRelativeTime } from './format';

export const WATCH_ACCOUNT: Record<WatchProvider, { brand: string; app: string }> = {
  coros_mcp: { brand: 'COROS', app: 'la app COROS' },
  garmin_training: { brand: 'Garmin', app: 'Garmin Connect' },
};

/** "Hoy · en COROS desde hace 5 min", "Mañana · enviando", "Hoy · COROS no recibe natación". */
export function sessionLine(session: WatchSession, brand: string, today: ISODate, now: Date = new Date()): string {
  const state =
    session.state === 'unsupported'
      ? `${brand} no recibe ${sportLabel(session.sport).toLowerCase()}`
      : session.state === 'sent'
        ? `en ${brand} desde ${formatRelativeTime(session.sentAt, now)}`
        : 'pendiente de enviar';
  return `${formatDayLabel(session.date, today)} · ${state}`;
}

/** What failed and when it is tried again: "COROS no responde. Lo reintentamos a las 18:05." */
export function deliveryError({ error, retryAt }: Pick<WatchDelivery, 'error' | 'retryAt'>, now: Date = new Date()): string | null {
  if (!error) return null;
  const at = retryAt ? new Date(retryAt) : null;
  // The server looks every 5 minutes: a time already past means any moment now.
  if (!at || at <= now) return at ? `${error} Lo reintentamos enseguida.` : error;
  return `${error} Lo reintentamos a las ${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}.`;
}

/** `?garmin=connected|error` of the way back from Garmin's consent; null if it is not there. */
export function garminReturn(url: string): 'connected' | 'error' | null {
  const value = /[?&]garmin=(connected|error)\b/.exec(url)?.[1];
  return value === 'connected' || value === 'error' ? value : null;
}
