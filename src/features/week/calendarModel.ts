/**
 * Pure layout for the Plan week calendar (Notion Calendar style, unit-tested): where each
 * session sits on the hour grid, the estimated hour of sessions without one, side-by-side
 * lanes for overlaps, the visible hour range and the key session(s) of the week.
 */
import { keySession, isDemanding } from '@/domain/briefingScript';
import { timeToMinutes, weekdayOf } from '@/domain/dates';
import { estimateTss } from '@/domain/load';
import type { ISODate, Sport, TrainingWindow, Workout } from '@/domain/types';

import { displayDurationMin } from '@/features/workouts/format';

import type { DayInterval } from './weekModel';

const MINUTES_PER_DAY = 24 * 60;
/** Hours shown when the week has no timed session. */
export const DEFAULT_HOURS = { start: 7, end: 21 } as const;
/** The grid never shrinks below this many hours, so a single session still reads as a day. */
const MIN_SPAN_HOURS = 8;
/** A session shorter than this still gets a readable block. */
const MIN_BLOCK_MIN = 15;
/** Height of one hour on the grid (pt). */
export const HOUR_HEIGHT = 44;
/** Room for the sport icon and the duration: short sessions grow a little rather than lose them. */
export const MIN_BLOCK_HEIGHT = 34;
/** Minutes a block takes on screen at its minimum height: lanes use it so short blocks never cover the next one. */
const MIN_VISUAL_MIN = Math.ceil((MIN_BLOCK_HEIGHT / HOUR_HEIGHT) * 60);

export interface CalendarBlock {
  workout: Workout;
  /** Minutes since midnight. */
  start: number;
  end: number;
  /** True when the session had no start time and we placed it in the athlete's usual window. */
  estimated: boolean;
  /** Column inside the day (0-based) and how many share that slot. */
  lane: number;
  lanes: number;
}

export interface CalendarDay {
  date: ISODate;
  /** Sessions on the hour grid (timed or estimated), with lanes. */
  blocks: CalendarBlock[];
  /** Training sessions we could not place (no start time and no usual window that day). */
  untimed: Workout[];
  /** A rest day: only "Descanso" entries, no training. */
  isRest: boolean;
  /** Training minutes of the day (skipped sessions excluded). */
  totalMin: number;
}

function isTraining(w: Workout): boolean {
  return w.sport !== 'rest';
}

function blockMinutes(w: Workout): number {
  return Math.max(MIN_BLOCK_MIN, displayDurationMin(w));
}

/** Start minute of a timed workout, null when it has no (valid) time. */
export function startMinutes(w: Pick<Workout, 'startTime'>): number | null {
  if (!w.startTime) return null;
  const m = timeToMinutes(w.startTime);
  return Number.isFinite(m) ? m : null;
}

function overlaps(start: number, end: number, taken: readonly DayInterval[]): DayInterval | undefined {
  return taken.find((i) => start < i.end && end > i.start);
}

/** First start ≥ `from` where `duration` fits without touching `taken`; null past midnight. */
function firstFree(from: number, duration: number, taken: readonly DayInterval[]): number | null {
  let candidate = from;
  // Each step jumps past one interval, so it ends after at most taken.length steps.
  for (let i = 0; i <= taken.length; i += 1) {
    const hit = overlaps(candidate, candidate + duration, taken);
    if (!hit) return candidate + duration <= MINUTES_PER_DAY ? candidate : null;
    candidate = hit.end;
  }
  return null;
}

/**
 * Estimated start of untimed sessions: the athlete's usual windows for that weekday, in order,
 * skipping busy time and sessions already placed. A session that fits no window goes right after
 * the previous one; with no window at all it stays untimed.
 */
export function estimateStarts(
  untimed: readonly Workout[],
  windows: readonly TrainingWindow[],
  taken: readonly DayInterval[],
): { placed: { workout: Workout; start: number }[]; unplaced: Workout[] } {
  const ordered = windows
    .map((w) => ({ start: timeToMinutes(w.start), end: timeToMinutes(w.end) }))
    .filter((w) => Number.isFinite(w.start) && Number.isFinite(w.end) && w.end > w.start)
    .sort((a, b) => a.start - b.start);
  if (ordered.length === 0) return { placed: [], unplaced: [...untimed] };

  return untimed.reduce<{ placed: { workout: Workout; start: number }[]; unplaced: Workout[]; taken: DayInterval[]; cursor: number }>(
    (acc, workout) => {
      const duration = blockMinutes(workout);
      const inWindow = ordered
        .map((win) => {
          const start = firstFree(Math.max(win.start, acc.cursor), duration, acc.taken);
          return start !== null && start + duration <= win.end ? start : null;
        })
        .find((s): s is number => s !== null);
      const start = inWindow ?? firstFree(Math.max(ordered[0]!.start, acc.cursor), duration, acc.taken);
      if (start === null) return { ...acc, unplaced: [...acc.unplaced, workout] };
      const end = start + duration;
      return {
        placed: [...acc.placed, { workout, start }],
        unplaced: acc.unplaced,
        taken: [...acc.taken, { start, end }],
        cursor: end,
      };
    },
    { placed: [], unplaced: [], taken: [...taken], cursor: 0 },
  );
}

/**
 * Side-by-side lanes for overlapping blocks (each overlap cluster shares its lane count). Overlap
 * is judged on the drawn extent: a 20' block is drawn ~47' tall, so a session right after it
 * goes to the next lane instead of hiding under it.
 */
export function assignLanes(blocks: readonly Omit<CalendarBlock, 'lane' | 'lanes'>[]): CalendarBlock[] {
  const drawnEnd = (b: { start: number; end: number }) => Math.max(b.end, b.start + MIN_VISUAL_MIN);
  const sorted = [...blocks].sort((a, b) => a.start - b.start || b.end - a.end);
  const clusters = sorted.reduce<Omit<CalendarBlock, 'lane' | 'lanes'>[][]>((acc, block) => {
    const last = acc[acc.length - 1];
    const lastEnd = last ? Math.max(...last.map(drawnEnd)) : -1;
    return last && block.start < lastEnd ? [...acc.slice(0, -1), [...last, block]] : [...acc, [block]];
  }, []);
  return clusters.flatMap((cluster) => {
    const laneEnds: number[] = [];
    const placed = cluster.map((block) => {
      const free = laneEnds.findIndex((end) => end <= block.start);
      const lane = free === -1 ? laneEnds.length : free;
      laneEnds[lane] = drawnEnd(block);
      return { ...block, lane };
    });
    return placed.map((block) => ({ ...block, lanes: laneEnds.length }));
  });
}

/** One day of the calendar: timed sessions, estimated ones and what is left without an hour. */
export function layoutDay(
  date: ISODate,
  workouts: readonly Workout[],
  windows: readonly TrainingWindow[],
  busy: readonly DayInterval[],
): CalendarDay {
  const training = workouts.filter(isTraining);
  const timed = training.flatMap((workout) => {
    const start = startMinutes(workout);
    return start === null ? [] : [{ workout, start, end: Math.min(MINUTES_PER_DAY, start + blockMinutes(workout)), estimated: false }];
  });
  const untimed = training.filter((w) => startMinutes(w) === null);
  const weekday = weekdayOf(date);
  const estimate = estimateStarts(
    untimed,
    windows.filter((w) => w.weekday === weekday),
    [...busy, ...timed.map(({ start, end }) => ({ start, end }))],
  );
  const estimated = estimate.placed.map(({ workout, start }) => ({ workout, start, end: start + blockMinutes(workout), estimated: true }));
  return {
    date,
    blocks: assignLanes([...timed, ...estimated]),
    untimed: estimate.unplaced,
    isRest: training.length === 0 && workouts.length > 0,
    totalMin: training.filter((w) => w.status !== 'skipped').reduce((sum, w) => sum + displayDurationMin(w), 0),
  };
}

/**
 * Hours the grid shows: the week's sessions with an hour of margin, at least `MIN_SPAN_HOURS`;
 * 07–21 for a week without timed sessions.
 */
export function hourRange(days: readonly CalendarDay[]): { start: number; end: number } {
  const blocks = days.flatMap((d) => d.blocks);
  if (blocks.length === 0) return { ...DEFAULT_HOURS };
  const first = Math.max(0, Math.floor(Math.min(...blocks.map((b) => b.start)) / 60) - 1);
  const last = Math.min(24, Math.ceil(Math.max(...blocks.map((b) => b.end)) / 60) + 1);
  const end = Math.min(24, Math.max(last, first + MIN_SPAN_HOURS));
  const start = Math.max(0, Math.min(first, end - MIN_SPAN_HOURS));
  return { start, end };
}

export interface WeekKeys {
  /** The session that matters most this week, null when there is none. */
  top: Workout | null;
  /** Every session marked as key (or the inferred one), most important first. */
  keys: Workout[];
  /** True when no session is marked as key and `top` is simply the most demanding one. */
  inferred: boolean;
}

/** Same ranking as the briefing's key session: demanding first, then the biggest load. */
const weight = (w: Workout): number => (isDemanding(w) ? 1000 : 0) + estimateTss(w);

/**
 * Key sessions of the week: the ones marked as key (rules engine, coach, Claude) ranked by
 * demand; without any, the most demanding session when it really is demanding.
 */
export function weekKeys(workouts: readonly Workout[]): WeekKeys {
  const candidates = workouts.filter((w) => isTraining(w) && w.status !== 'skipped');
  const marked = candidates.filter((w) => w.isKey);
  if (marked.length > 0) {
    const ranked = [...marked].sort((a, b) => weight(b) - weight(a) || a.date.localeCompare(b.date));
    return { top: ranked[0] ?? null, keys: ranked, inferred: false };
  }
  const heaviest = keySession(candidates);
  return heaviest && isDemanding(heaviest) ? { top: heaviest, keys: [heaviest], inferred: true } : { top: null, keys: [], inferred: false };
}

const SPORT_ORDER: readonly Sport[] = ['swim', 'bike', 'run', 'brick', 'strength', 'mobility', 'other'];

/** Training minutes per sport this week (skipped excluded), in the app's sport order. */
export function sportTotals(workouts: readonly Workout[]): { sport: Sport; minutes: number; count: number }[] {
  return SPORT_ORDER.map((sport) => {
    const list = workouts.filter((w) => w.sport === sport && w.status !== 'skipped');
    return { sport, minutes: list.reduce((sum, w) => sum + displayDurationMin(w), 0), count: list.length };
  }).filter((t) => t.count > 0);
}

/** Compact duration for narrow calendar columns: 45 → "45'", 90 → "1h30", 120 → "2h". */
export function compactDuration(min: number): string {
  const total = Number.isFinite(min) ? Math.max(0, Math.round(min)) : 0;
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m}'`;
  return m === 0 ? `${h}h` : `${h}h${String(m).padStart(2, '0')}`;
}

/** "08:00" from minutes since midnight. */
export function clock(minutes: number): string {
  const m = Math.max(0, Math.min(MINUTES_PER_DAY - 1, Math.round(minutes)));
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/** Spanish one-letter weekday initials, Monday first (L M X J V S D). */
export const WEEKDAY_INITIALS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'] as const;
