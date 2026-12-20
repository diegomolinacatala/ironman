/**
 * Statistics of a natural period (Monday–Sunday week, calendar month, calendar year), for the
 * «Estadísticas» rewind in Progreso. Pure: workouts in, figures out.
 *
 * Only completed sessions count (rest days never). Time is the watch's time when there is one
 * (`completed.durationMin`), else the planned duration. Intensity split: a session with steps
 * spreads its time over the intensity of each step (repeats included, scaled to the time
 * actually done); one without steps counts whole at its own intensity. There is no
 * second-by-second heart rate per zone, so this is the structure of what was trained.
 */
import { format } from 'date-fns';
import { es } from 'date-fns/locale/es';

import { addDays, diffDays, isoWeekNumber, parseISODate, startOfWeek, timeToMinutes, weekdayOf } from './dates';
import { INTENSITIES, type ISODate, type Intensity, type Sport, type Workout, type WorkoutStep } from './types';

export type StatsScope = 'week' | 'month' | 'year';

export const STATS_SCOPES: readonly StatsScope[] = ['week', 'month', 'year'];

export interface StatsPeriod {
  scope: StatsScope;
  from: ISODate;
  to: ISODate;
  /** «14 – 20 dic 2026», «Diciembre 2026», «2026». */
  label: string;
  /** For comparisons: «la semana pasada» style nouns: «semana 50», «noviembre», «2025». */
  short: string;
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

function capitalize(s: string): string {
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}

function ymd(date: ISODate): { y: number; m: number } {
  return { y: Number(date.slice(0, 4)), m: Number(date.slice(5, 7)) };
}

function lastDayOfMonth(y: number, m: number): number {
  return new Date(y, m, 0).getDate();
}

/** The natural period of `scope` that contains `anchor`. */
export function periodFor(scope: StatsScope, anchor: ISODate): StatsPeriod {
  if (scope === 'week') {
    const from = startOfWeek(anchor);
    const to = addDays(from, 6);
    const start = parseISODate(from);
    const end = parseISODate(to);
    const tail = format(end, 'd MMM yyyy', { locale: es });
    const label =
      start.getMonth() === end.getMonth() ? `${start.getDate()} – ${tail}` : `${format(start, 'd MMM', { locale: es })} – ${tail}`;
    return { scope, from, to, label, short: `semana ${isoWeekNumber(from)}` };
  }
  const { y, m } = ymd(anchor);
  if (scope === 'month') {
    const from = `${y}-${pad(m)}-01`;
    const to = `${y}-${pad(m)}-${pad(lastDayOfMonth(y, m))}`;
    const month = format(parseISODate(from), 'MMMM', { locale: es });
    return {
      scope,
      from,
      to,
      label: `${capitalize(month)} ${y}`,
      short: month,
    };
  }
  return {
    scope,
    from: `${y}-01-01`,
    to: `${y}-12-31`,
    label: String(y),
    short: String(y),
  };
}

/** The period `delta` steps before (negative) or after (positive). */
export function shiftPeriod(period: StatsPeriod, delta: number): StatsPeriod {
  if (period.scope === 'week') return periodFor('week', addDays(period.from, delta * 7));
  const { y, m } = ymd(period.from);
  if (period.scope === 'month') {
    const index = y * 12 + (m - 1) + delta;
    return periodFor('month', `${Math.floor(index / 12)}-${pad((index % 12) + 1)}-01`);
  }
  return periodFor('year', `${y + delta}-01-01`);
}

export function isCurrentPeriod(period: StatsPeriod, today: ISODate): boolean {
  return today >= period.from && today <= period.to;
}

export function isFuturePeriod(period: StatsPeriod, today: ISODate): boolean {
  return period.from > today;
}

// ---------------------------------------------------------------------------
// Session helpers
// ---------------------------------------------------------------------------

/** Completed, not a rest day. */
export function countsAsTraining(w: Workout): boolean {
  return w.status === 'completed' && w.sport !== 'rest';
}

export function doneMinutes(w: Workout): number {
  const m = w.completed?.durationMin ?? w.durationMin;
  return Number.isFinite(m) && m > 0 ? m : 0;
}

export function doneDistance(w: Workout): number {
  const d = w.completed?.distanceM ?? w.distanceM ?? 0;
  return Number.isFinite(d) && d > 0 ? d : 0;
}

/** Sessions that were in the plan (not activities that arrived from the watch or Claude on their own). */
export function wasPlanned(w: Workout): boolean {
  return !w.externalId || !/^(garmin|coros|healthkit|claude):/.test(w.externalId);
}

function stepIntensity(step: WorkoutStep, fallback: Intensity): Intensity {
  if (step.intensity) return step.intensity;
  return step.kind === 'work' ? fallback : 'recovery';
}

function stepMinutes(step: WorkoutStep): number {
  const repeat = Math.max(1, step.repeat ?? 1);
  const base = step.durationMin ?? (step.distanceM != null ? step.distanceM / 50 : 0);
  return Math.max(0, base) * repeat;
}

/** Minutes done at each intensity in one session (see the file header). */
export function intensityMinutes(w: Workout): Partial<Record<Intensity, number>> {
  const total = doneMinutes(w);
  if (total <= 0) return {};
  const parts = (w.steps ?? []).map((s) => ({
    intensity: stepIntensity(s, w.intensity),
    minutes: stepMinutes(s),
  }));
  const planned = parts.reduce((sum, p) => sum + p.minutes, 0);
  if (planned <= 0) return { [w.intensity]: total };
  const out: Partial<Record<Intensity, number>> = {};
  for (const p of parts) out[p.intensity] = (out[p.intensity] ?? 0) + (p.minutes / planned) * total;
  return out;
}

// ---------------------------------------------------------------------------
// The figures
// ---------------------------------------------------------------------------

export interface SportStat {
  sport: Sport;
  minutes: number;
  sessions: number;
  distanceM: number;
  /** Share of the period's training time, 0-1. */
  share: number;
}

export interface IntensitySplit {
  /** null = every sport together. */
  sport: Sport | null;
  minutes: number;
  /** Ordered Z1 → race; only intensities with time. */
  parts: { intensity: Intensity; minutes: number; share: number }[];
  /** Z1 + Z2 share (the «80» of 80/20), 0-1. */
  easyShare: number;
}

export interface TimelineBucket {
  key: string;
  /** «L», «1», «ene». */
  label: string;
  from: ISODate;
  to: ISODate;
  minutes: number;
  bySport: { sport: Sport; minutes: number }[];
  /** Entirely after today: drawn empty and lighter. */
  future: boolean;
  isCurrent: boolean;
}

export interface DayCell {
  date: ISODate;
  minutes: number;
  sessions: number;
  /** Sport with the most minutes that day. */
  sport: Sport | null;
  future: boolean;
}

export interface PeriodRecord {
  key: 'longestRun' | 'longestRide' | 'longestSwim' | 'longestSession' | 'bestRunPace';
  label: string;
  value: string;
  date: ISODate;
  title: string;
  sport: Sport;
}

export interface PeriodStats {
  period: StatsPeriod;
  /** Days of the period up to today (all of them for a past period). */
  elapsedDays: number;
  totalDays: number;
  trainedDays: number;
  sessions: number;
  /** Days with two or more sessions. */
  doubleDays: number;
  totalMinutes: number;
  /** Previous period's total, for the comparison (null when it had nothing). */
  previousMinutes: number | null;
  /** (total − previous) / previous, null without a previous figure. */
  change: number | null;
  bySport: SportStat[];
  /** Every sport together, then run, bike and swim when they have time. */
  intensity: IntensitySplit[];
  timeline: TimelineBucket[];
  days: DayCell[];
  /** Minutes by weekday, 0 = Monday. */
  weekdays: number[];
  /** Sessions by time of day (sessions without a start time are left out). */
  dayparts: {
    key: 'morning' | 'midday' | 'afternoon' | 'evening';
    label: string;
    sessions: number;
  }[];
  longestStreak: number;
  /** Planned sessions due by today that were done / due. */
  plan: { done: number; due: number };
  loadTotal: number;
  kcalTotal: number;
  /** Average training hours per week over the elapsed part (month and year). */
  weeklyAverageMinutes: number;
  records: PeriodRecord[];
  hasData: boolean;
}

const SPORT_ORDER: readonly Sport[] = ['swim', 'bike', 'run', 'brick', 'strength', 'mobility', 'other'];
const SPLIT_SPORTS: readonly Sport[] = ['run', 'bike', 'swim'];
const MONTH_LETTERS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const WEEKDAY_LETTERS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];

function splitOf(sport: Sport | null, sessions: readonly Workout[]): IntensitySplit {
  const sum: Partial<Record<Intensity, number>> = {};
  for (const w of sessions) {
    for (const [k, v] of Object.entries(intensityMinutes(w)) as [Intensity, number][]) sum[k] = (sum[k] ?? 0) + v;
  }
  const minutes = INTENSITIES.reduce((acc, i) => acc + (sum[i] ?? 0), 0);
  const parts = INTENSITIES.filter((i) => (sum[i] ?? 0) > 0).map((i) => ({
    intensity: i,
    minutes: sum[i] ?? 0,
    share: minutes > 0 ? (sum[i] ?? 0) / minutes : 0,
  }));
  const easy = (sum.recovery ?? 0) + (sum.endurance ?? 0);
  return { sport, minutes, parts, easyShare: minutes > 0 ? easy / minutes : 0 };
}

function bySportOf(sessions: readonly Workout[]): { sport: Sport; minutes: number }[] {
  const map = new Map<Sport, number>();
  for (const w of sessions) map.set(w.sport, (map.get(w.sport) ?? 0) + doneMinutes(w));
  return SPORT_ORDER.filter((s) => (map.get(s) ?? 0) > 0).map((s) => ({
    sport: s,
    minutes: map.get(s) ?? 0,
  }));
}

function bucketsFor(period: StatsPeriod, today: ISODate): Omit<TimelineBucket, 'minutes' | 'bySport'>[] {
  if (period.scope === 'year') {
    const y = Number(period.from.slice(0, 4));
    return MONTH_LETTERS.map((label, i) => {
      const from = `${y}-${pad(i + 1)}-01`;
      const to = `${y}-${pad(i + 1)}-${pad(lastDayOfMonth(y, i + 1))}`;
      return {
        key: from,
        label,
        from,
        to,
        future: from > today,
        isCurrent: today >= from && today <= to,
      };
    });
  }
  const days = diffDays(period.to, period.from) + 1;
  return Array.from({ length: days }, (_, i) => {
    const date = addDays(period.from, i);
    const label = period.scope === 'week' ? WEEKDAY_LETTERS[weekdayOf(date)] : String(Number(date.slice(8, 10)));
    return {
      key: date,
      label,
      from: date,
      to: date,
      future: date > today,
      isCurrent: date === today,
    };
  });
}

function longestStreakOf(trained: ReadonlySet<ISODate>, from: ISODate, to: ISODate): number {
  let best = 0;
  let run = 0;
  for (let d = from; d <= to; d = addDays(d, 1)) {
    run = trained.has(d) ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return best;
}

function paceText(secPerKm: number): string {
  const s = Math.round(secPerKm);
  return `${Math.floor(s / 60)}:${pad(s % 60)} /km`;
}

function km(m: number): string {
  const v = Math.round(m / 100) / 10;
  return `${Number.isInteger(v) ? v : v.toFixed(1).replace('.', ',')} km`;
}

function hm(min: number): string {
  const t = Math.round(min);
  const h = Math.floor(t / 60);
  const m = t % 60;
  return h === 0 ? `${m} min` : m === 0 ? `${h} h` : `${h} h ${m} min`;
}

function recordsOf(sessions: readonly Workout[]): PeriodRecord[] {
  const out: PeriodRecord[] = [];
  const longest = (sport: Sport) =>
    sessions.filter((w) => w.sport === sport && doneDistance(w) > 0).sort((a, b) => doneDistance(b) - doneDistance(a))[0];
  const run = longest('run');
  if (run)
    out.push({
      key: 'longestRun',
      label: 'Tirada más larga',
      value: km(doneDistance(run)),
      date: run.date,
      title: run.title,
      sport: 'run',
    });
  const ride = longest('bike');
  if (ride)
    out.push({
      key: 'longestRide',
      label: 'Salida más larga',
      value: km(doneDistance(ride)),
      date: ride.date,
      title: ride.title,
      sport: 'bike',
    });
  const swim = longest('swim');
  if (swim) {
    out.push({
      key: 'longestSwim',
      label: 'Nado más largo',
      value: `${String(Math.round(doneDistance(swim))).replace(/\B(?=(\d{3})+(?!\d))/g, '.')} m`,
      date: swim.date,
      title: swim.title,
      sport: 'swim',
    });
  }
  const paced = sessions
    .filter((w) => w.sport === 'run' && doneDistance(w) >= 5000 && doneMinutes(w) > 0)
    .map((w) => ({ w, pace: (doneMinutes(w) * 60) / (doneDistance(w) / 1000) }))
    .filter((p) => p.pace >= 150 && p.pace <= 600)
    .sort((a, b) => a.pace - b.pace)[0];
  if (paced) {
    out.push({
      key: 'bestRunPace',
      label: 'Mejor ritmo medio (≥ 5 km)',
      value: paceText(paced.pace),
      date: paced.w.date,
      title: paced.w.title,
      sport: 'run',
    });
  }
  const long = [...sessions].sort((a, b) => doneMinutes(b) - doneMinutes(a))[0];
  if (long)
    out.push({
      key: 'longestSession',
      label: 'Sesión más larga',
      value: hm(doneMinutes(long)),
      date: long.date,
      title: long.title,
      sport: long.sport,
    });
  return out;
}

function daypartOf(time: string | null): 'morning' | 'midday' | 'afternoon' | 'evening' | null {
  if (!time) return null;
  const m = timeToMinutes(time);
  if (!Number.isFinite(m)) return null;
  if (m < 12 * 60) return 'morning';
  if (m < 16 * 60) return 'midday';
  if (m < 20 * 60) return 'afternoon';
  return 'evening';
}

/**
 * @param workouts any workouts; only those in the period (and the previous one, for the
 *   comparison) are read
 */
export function periodStats(period: StatsPeriod, workouts: readonly Workout[], today: ISODate): PeriodStats {
  const inPeriod = workouts.filter((w) => w.date >= period.from && w.date <= period.to);
  const sessions = inPeriod.filter(countsAsTraining);
  const prev = shiftPeriod(period, -1);
  const prevMinutes = workouts
    .filter((w) => w.date >= prev.from && w.date <= prev.to && countsAsTraining(w))
    .reduce((s, w) => s + doneMinutes(w), 0);

  const totalDays = diffDays(period.to, period.from) + 1;
  const lastElapsed = today < period.to ? today : period.to;
  const elapsedDays = lastElapsed < period.from ? 0 : diffDays(lastElapsed, period.from) + 1;

  const byDate = new Map<ISODate, Workout[]>();
  for (const w of sessions) byDate.set(w.date, [...(byDate.get(w.date) ?? []), w]);
  const trained = new Set(byDate.keys());

  const totalMinutes = sessions.reduce((s, w) => s + doneMinutes(w), 0);
  const sportMinutes = bySportOf(sessions);
  const bySport: SportStat[] = sportMinutes.map(({ sport, minutes }) => {
    const mine = sessions.filter((w) => w.sport === sport);
    return {
      sport,
      minutes,
      sessions: mine.length,
      distanceM: mine.reduce((s, w) => s + doneDistance(w), 0),
      share: totalMinutes > 0 ? minutes / totalMinutes : 0,
    };
  });

  const intensity = [
    splitOf(null, sessions),
    ...SPLIT_SPORTS.map((s) =>
      splitOf(
        s,
        sessions.filter((w) => w.sport === s),
      ),
    ),
  ].filter((split) => split.minutes > 0);

  const timeline: TimelineBucket[] = bucketsFor(period, today).map((b) => {
    const mine = sessions.filter((w) => w.date >= b.from && w.date <= b.to);
    const parts = bySportOf(mine);
    return {
      ...b,
      minutes: parts.reduce((s, p) => s + p.minutes, 0),
      bySport: parts,
    };
  });

  const days: DayCell[] = Array.from({ length: totalDays }, (_, i) => {
    const date = addDays(period.from, i);
    const mine = byDate.get(date) ?? [];
    const parts = bySportOf(mine).sort((a, b) => b.minutes - a.minutes);
    return {
      date,
      minutes: parts.reduce((s, p) => s + p.minutes, 0),
      sessions: mine.length,
      sport: parts[0]?.sport ?? null,
      future: date > today,
    };
  });

  const weekdays = [0, 0, 0, 0, 0, 0, 0];
  for (const w of sessions) weekdays[weekdayOf(w.date)] += doneMinutes(w);

  const dayparts = (
    [
      ['morning', 'Mañana'],
      ['midday', 'Mediodía'],
      ['afternoon', 'Tarde'],
      ['evening', 'Noche'],
    ] as const
  ).map(([key, label]) => ({
    key,
    label,
    sessions: sessions.filter((w) => daypartOf(w.startTime) === key).length,
  }));

  // Due: planned sessions of past days, and today's once they are done or skipped.
  const due = inPeriod.filter(
    (w) => w.sport !== 'rest' && wasPlanned(w) && (w.date < today || (w.date === today && w.status !== 'planned')),
  );
  const plan = {
    done: due.filter((w) => w.status === 'completed').length,
    due: due.length,
  };

  const elapsedWeeks = Math.max(1, elapsedDays / 7);

  return {
    period,
    elapsedDays,
    totalDays,
    trainedDays: trained.size,
    sessions: sessions.length,
    doubleDays: [...byDate.values()].filter((list) => list.length >= 2).length,
    totalMinutes,
    previousMinutes: prevMinutes > 0 ? prevMinutes : null,
    change: prevMinutes > 0 ? (totalMinutes - prevMinutes) / prevMinutes : null,
    bySport,
    intensity,
    timeline,
    days,
    weekdays,
    dayparts,
    longestStreak: longestStreakOf(trained, period.from, period.to),
    plan,
    loadTotal: sessions.reduce((s, w) => s + (w.completed?.tss ?? w.tss ?? 0), 0),
    kcalTotal: sessions.reduce((s, w) => s + (w.completed?.kcal ?? 0), 0),
    weeklyAverageMinutes: period.scope === 'week' ? totalMinutes : totalMinutes / elapsedWeeks,
    records: recordsOf(sessions),
    hasData: sessions.length > 0,
  };
}

/** «Lunes» style name of the weekday with the most minutes, or null. */
export function favouriteWeekday(weekdays: readonly number[]): number | null {
  const max = Math.max(...weekdays);
  return max > 0 ? weekdays.indexOf(max) : null;
}
