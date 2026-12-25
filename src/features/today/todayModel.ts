/** Pure helpers for Hoy: titles, race line, readiness word and refresh source. Unit-tested. */
import { diffDays, formatDayLong } from '@/domain/dates';
import type { Readiness } from '@/domain/readiness';
import type { ISODate, WatchBrand } from '@/domain/types';
import { raceShortName } from '@/features/races/raceModel';

/** "Buenos días" until 14:00, "Buenas tardes" until 21:00, "Buenas noches" otherwise. */
export function greetingFor(hour: number): string {
  if (hour >= 6 && hour < 14) return 'Buenos días';
  if (hour >= 14 && hour < 21) return 'Buenas tardes';
  return 'Buenas noches';
}

/** First word of a display name ("Diego Molina" → "Diego"), or null when empty. */
export function firstName(displayName: string | null | undefined): string | null {
  const first = (displayName ?? '').trim().split(/\s+/)[0];
  return first ? first : null;
}

/** "Buenos días, Diego" (or just "Buenos días" without a name). */
export function greeting(displayName: string | null | undefined, now: Date = new Date()): string {
  const salute = greetingFor(now.getHours());
  const name = firstName(displayName);
  return name ? `${salute}, ${name}` : salute;
}

/** "Martes 15": the title of Hoy. */
export function dayTitle(date: ISODate): string {
  const [weekday = '', day = ''] = formatDayLong(date).split(' ');
  return `${weekday.charAt(0).toUpperCase()}${weekday.slice(1)} ${day}`;
}

/** "168 días para Valencia" (null without a race). */
export function raceCountdownLine(race: { name: string; date: ISODate } | null, today: ISODate): string | null {
  if (!race) return null;
  const place = raceShortName(race.name);
  const days = Math.max(0, diffDays(race.date, today));
  if (days === 0) return `Hoy es ${place}`;
  if (days === 1) return `Mañana es ${place}`;
  return `${days} días para ${place}`;
}

/** One word for the readiness ring on Hoy. */
export function readinessWord(level: Readiness['level']): string {
  if (level === 'green') return 'Listo';
  if (level === 'amber') return 'Normal';
  if (level === 'red') return 'Cansado';
  return 'Sin datos';
}

/** Report headline for Hoy without its «Hoy natación…» part: the session is right below it. */
export function headlineForHoy(headline: string | null): string | null {
  if (!headline) return null;
  return headline.split(' · ').filter((part) => !/^hoy\s/i.test(part)).join(' · ') || null;
}

export type RefreshSync = 'garmin' | 'health' | null;

export interface RefreshSyncInput {
  /** Profile watch; null / absent = not chosen (treated as Garmin). */
  watchBrand: WatchBrand | null | undefined;
  garminConnected: boolean;
  /** Apple Salud is available on this device (native iOS) and enabled for this account. */
  healthReady: boolean;
}

/** What to pull before refetching: Garmin through its API; any other watch, or a Garmin without its key, through Apple Salud. */
export function refreshSyncFor({ watchBrand, garminConnected, healthReady }: RefreshSyncInput): RefreshSync {
  if (watchBrand !== 'coros' && garminConnected) return 'garmin';
  return healthReady ? 'health' : null;
}
