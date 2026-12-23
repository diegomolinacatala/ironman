/**
 * Tú › Conexiones: one calm line per connection with its live status and the
 * one-tap fix (pure view models).
 */
import { garminStatusOf, isGarminLinked } from '@/domain/garminSync';
import type { IntegrationStatus, ISODate, PersonalToken, Profile, Race } from '@/domain/types';

import { alarmLabel } from '../onboarding/calendarModel';
import { latestUsedClaudeToken } from '../onboarding/connectModel';
import { nextRace } from '../onboarding/goalModel';
import { isCorosDirectConnected } from '../settings/corosDirectModel';
import { daysUntil, formatRelativeTime } from '../settings/format';
import type { StatusTone } from '../settings/garminModel';
import { watchBrandOf } from '../settings/watchBrand';

export type ConnectionAction = { kind: 'sync' | 'open'; label: string } | null;

export interface ConnectionView {
  tone: StatusTone;
  status: string;
  detail: string | null;
  action: ConnectionAction;
}

const OPEN = (label: string): ConnectionAction => ({ kind: 'open', label });

/** Tú › Reloj: where the watch data really comes from, not the brand chosen. */
export function watchValue(
  profile: Pick<Profile, 'watchBrand'>,
  integrations: readonly IntegrationStatus[] | undefined,
  healthEnabled: boolean,
): string {
  if (isGarminLinked(garminStatusOf(integrations))) return 'Garmin';
  if (isCorosDirectConnected(integrations)) return 'COROS';
  if (healthEnabled) return watchBrandOf(profile) === 'coros' ? 'COROS' : 'Apple Salud';
  return 'Sin conectar';
}

export function claudeConnectionView(tokens: readonly PersonalToken[] | undefined, now: Date = new Date()): ConnectionView {
  const used = latestUsedClaudeToken(tokens ?? []);
  if (used?.lastUsedAt) {
    return { tone: 'success', status: 'Conectado', detail: `Último uso ${formatRelativeTime(used.lastUsedAt, now)}`, action: null };
  }
  return { tone: 'muted', status: 'Sin conectar', detail: 'Habla con Claude de tu plan y lo cambia por ti.', action: OPEN('Conectar') };
}

/** Suscripción de calendario (webcal/ICS): active links, or how to get one. */
export function calendarFeedConnectionView(tokens: readonly PersonalToken[] | undefined): ConnectionView {
  const active = (tokens ?? []).filter((t) => t.scope === 'ics' && !t.revokedAt).length;
  if (active > 0) {
    return { tone: 'success', status: active === 1 ? 'Activa' : `${active} enlaces`, detail: 'Tus entrenos en cualquier app de calendario.', action: null };
  }
  return { tone: 'muted', status: 'Sin enlace', detail: 'Tus entrenos en Google Calendar, Outlook o cualquier app.', action: null };
}

export interface TrainingCalendarLike {
  available: boolean;
  enabled: boolean;
  permission: 'granted' | 'denied' | 'undetermined';
  alarmMinutes: number;
}

export function calendarConnectionView(calendar: TrainingCalendarLike): ConnectionView {
  if (!calendar.available) return { tone: 'muted', status: 'Solo en iPhone', detail: 'Tus entrenos en el calendario del iPhone.', action: null };
  if (calendar.enabled) {
    return { tone: 'success', status: 'Activado', detail: `Tus entrenos en tu calendario · ${alarmLabel(calendar.alarmMinutes)}`, action: null };
  }
  if (calendar.permission === 'denied') {
    return { tone: 'warning', status: 'Sin permiso', detail: 'Dale acceso en Ajustes del iPhone.', action: OPEN('Arreglar') };
  }
  return { tone: 'muted', status: 'Desactivado', detail: 'Apunta tus entrenos con aviso antes de cada uno.', action: OPEN('Activar') };
}

export interface RaceCountdown {
  days: number;
  /** "128 días" / "1 día" / "Hoy". */
  value: string;
  name: string;
}

/** Countdown to the next race (A first, then the earliest), or null. */
export function raceCountdown(races: readonly Race[] | undefined, today: ISODate): RaceCountdown | null {
  const next = nextRace(races ?? [], today);
  if (!next) return null;
  const days = daysUntil(next.date, today);
  const value = days === 0 ? 'Hoy' : days === 1 ? '1 día' : `${days} días`;
  return { days, value, name: next.name };
}
