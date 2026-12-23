/**
 * The morning check-in (pure, unit-tested): it opens by itself the first time the app is opened in
 * the morning, and last night from the watch shows before the written report arrives.
 */
import { addDays } from '@/domain/dates';
import type { DailyMetrics, ISODate, MetricsSource, SleepSnapshot } from '@/domain/types';

/** The ritual opens on its own from 04:00 to 13:59 (local), once per day. */
export const MORNING_START_HOUR = 4;
export const MORNING_END_HOUR = 14;

export function isMorning(now: Date): boolean {
  const hour = now.getHours();
  return hour >= MORNING_START_HOUR && hour < MORNING_END_HOUR;
}

export interface MorningGateInput {
  now: Date;
  today: ISODate;
  /** Today's check-in is already saved (from any screen). */
  checkinDone: boolean;
  /** Another check-in in the last few days: the athlete uses it. */
  usedLately: boolean;
  /** Last date the ritual was opened on this device (null = never). */
  lastShown: ISODate | null;
}

/**
 * Opens by itself only in the morning, without today's check-in, once per day, and only for who uses it: the first one
 * is started by hand from Hoy, and after a few mornings without answering it stops insisting.
 */
export function shouldOpenMorning({ now, today, checkinDone, usedLately, lastShown }: MorningGateInput): boolean {
  return isMorning(now) && !checkinDone && usedLately && lastShown !== today;
}

// ---------------------------------------------------------------------------
// Last night from the watch, before the written report arrives
// ---------------------------------------------------------------------------

const SOURCE_RANK: Record<MetricsSource, number> = { garmin: 0, coros: 1, healthkit: 2, manual: 3 };
const BASELINE_NIGHTS = 7;

type NightKey = 'hrvMs' | 'restingHr' | 'sleepHours' | 'sleepScore' | 'bodyBattery';

function valueOn(metrics: readonly DailyMetrics[], date: ISODate, key: NightKey): number | null {
  const rows = metrics.filter((m) => m.date === date).sort((a, b) => SOURCE_RANK[a.source] - SOURCE_RANK[b.source]);
  for (const row of rows) {
    const v = row[key];
    if (typeof v === 'number' && Number.isFinite(v)) return v;
  }
  return null;
}

function baseline(metrics: readonly DailyMetrics[], date: ISODate, key: NightKey): number | null {
  const values: number[] = [];
  for (let i = 1; i <= BASELINE_NIGHTS; i += 1) {
    const v = valueOn(metrics, addDays(date, -i), key);
    if (v !== null) values.push(v);
  }
  if (values.length < 3) return null;
  return values.reduce((sum, v) => sum + v, 0) / values.length;
}

/**
 * Last night as the briefing's `SleepSnapshot`, built on the phone from the watch rows (Garmin >
 * COROS > Apple Salud > manual) so the numbers show at once; null when there is nothing.
 */
export function localNight(metrics: readonly DailyMetrics[], date: ISODate): SleepSnapshot | null {
  const hours = valueOn(metrics, date, 'sleepHours');
  const score = valueOn(metrics, date, 'sleepScore');
  const hrvMs = valueOn(metrics, date, 'hrvMs');
  const restingHr = valueOn(metrics, date, 'restingHr');
  const bodyBattery = valueOn(metrics, date, 'bodyBattery');
  if ([hours, score, hrvMs, restingHr, bodyBattery].every((v) => v === null)) return null;
  return {
    hours,
    score,
    deepMin: null,
    lightMin: null,
    remMin: null,
    awakeMin: null,
    start: null,
    end: null,
    hrvMs,
    hrvBaselineMs: baseline(metrics, date, 'hrvMs'),
    restingHr,
    restingHrBaseline: baseline(metrics, date, 'restingHr'),
    bodyBattery,
  };
}
