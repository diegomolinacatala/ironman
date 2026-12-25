/** Tú › Reloj: what the athlete's watch account holds of today and tomorrow, in words (pure). */
import { formatDayLabel } from '@/domain/dates';
import type { ISODate, WatchDelivery, WatchProvider, WatchSession } from '@/domain/types';

import { formatRelativeTime } from './format';

export const WATCH_ACCOUNT: Record<WatchProvider, { brand: string; app: string }> = {
  coros_mcp: { brand: 'COROS', app: 'la app COROS' },
  garmin_training: { brand: 'Garmin', app: 'Garmin Connect' },
};

/** "Hoy · enviado hace 5 min", "Mañana · pendiente de enviar", "Hoy · no se envía a COROS". */
export function sessionLine(session: WatchSession, brand: string, today: ISODate, now: Date = new Date()): string {
  const states: Record<WatchSession['state'], string> = {
    sent: `enviado ${formatRelativeTime(session.sentAt, now)}`,
    changed: 'cambio pendiente de enviar',
    pending: 'pendiente de enviar',
    unsupported: `no se envía a ${brand}`,
  };
  return `${formatDayLabel(session.date, today)} · ${states[session.state]}`;
}

/** What failed and when it is tried again: "COROS no responde. Lo reintentamos a las 18:05." */
export function deliveryError({ error, retryAt }: Pick<WatchDelivery, 'error' | 'retryAt'>, now: Date = new Date()): string | null {
  if (!error) return null;
  const at = retryAt ? new Date(retryAt) : null;
  // The server looks every 5 minutes: a time already past means any moment now.
  if (!at || at <= now) return at ? `${error} Lo reintentamos enseguida.` : error;
  return `${error} Lo reintentamos a las ${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}.`;
}

/** The line under the list: what is left to do for it to be on the watch, or what stays there when it is off. */
export function deliveryNote({ provider, enabled, sessions }: Pick<WatchDelivery, 'provider' | 'enabled' | 'sessions'>): string | null {
  const { brand, app } = WATCH_ACCOUNT[provider];
  if (!enabled) return sessions.some((s) => s.state === 'sent' || s.state === 'changed') ? `Lo ya enviado sigue en ${brand} y no se actualiza.` : null;
  if (sessions.length === 0) return 'No queda nada para hoy ni mañana.';
  return sessions.some((s) => s.state !== 'unsupported') ? `Pasan al reloj al sincronizarlo con ${app}.` : null;
}

/** What Garmin's consent sends back in `?garmin=authorized&code=…&state=…`; null when it was refused. */
export function garminConsent(url: string): { code: string; state: string } | null {
  const params = new URLSearchParams(url.slice(url.indexOf('?') + 1));
  const [code, state] = [params.get('code'), params.get('state')];
  return params.get('garmin') === 'authorized' && code && state ? { code, state } : null;
}
