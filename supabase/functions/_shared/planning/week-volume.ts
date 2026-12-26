/**
 * The weekly-volume half of the week check (docs/COACH.md §4.2): minutes per
 * week before and after the changes, the athlete's target for each week, the
 * weekly run cap, their days a week, and the warnings they produce. Only what
 * the changes make worse is reported.
 */
import { addDays, startOfWeek } from '../dates.ts';
import type { ISODate, Workout } from '../types.ts';
import { dayLabel } from './agenda.ts';
import type { LocalNow } from './agenda.ts';
import type { PlanningContext } from './context.ts';
import { workoutRunMinutes } from './domain/runVolume.ts';
import { formatMinutes } from './labels.ts';
import type { PlanWarning, WeekTotalsView } from './week-check.ts';

/** More than this over the week's target is too much. */
const OVER_TARGET_RATIO = 1.1;
/** Below this share of the target, with real minutes taken out, is too little. */
const UNDER_TARGET_RATIO = 0.7;
const UNDER_TARGET_MIN_REMOVED = 45;
const DAYS_PER_WEEK = 7;

/** A session that takes time: not skipped, not a rest day. */
export const isActive = (w: Workout): boolean => w.status !== 'skipped' && w.sport !== 'rest';

const inWeek = (w: Workout, weekStart: ISODate): boolean => w.date >= weekStart && w.date <= addDays(weekStart, DAYS_PER_WEEK - 1);

/** Minutes of the week: the completed minutes once done, the planned ones before. */
export function weekMinutes(list: readonly Workout[], weekStart: ISODate): number {
  return list
    .filter((w) => isActive(w) && inWeek(w, weekStart))
    .reduce((sum, w) => sum + (w.status === 'completed' ? (w.completed?.durationMin ?? w.durationMin) : w.durationMin), 0);
}

/** Run minutes of the week (a brick counts its run leg). */
export function weekRunMinutes(list: readonly Workout[], weekStart: ISODate): number {
  return Math.round(list.filter((w) => isActive(w) && inWeek(w, weekStart)).reduce((sum, w) => sum + workoutRunMinutes(w), 0));
}

/** Sessions on each training day of the week, fewest first: done or still to come (a missed one does not count). */
function sessionsPerDay(list: readonly Workout[], weekStart: ISODate, today: ISODate): number[] {
  const days = new Map<ISODate, number>();
  for (const w of list) if (isActive(w) && inWeek(w, weekStart) && (w.status === 'completed' || w.date >= today)) days.set(w.date, (days.get(w.date) ?? 0) + 1);
  return [...days.values()].sort((a, b) => a - b);
}

/** Sessions to take out to get the week back to `maxDays`: those of its lightest days. */
export function sessionsOverDays(list: readonly Workout[], weekStart: ISODate, today: ISODate, maxDays: number): number {
  const days = sessionsPerDay(list, weekStart, today);
  return days.slice(0, Math.max(0, days.length - maxDays)).reduce((sum, n) => sum + n, 0);
}

function targetFor(context: PlanningContext, weekStart: ISODate): number | null {
  if (weekStart === context.weekStart) return context.phase.targetMinutes;
  return context.season.weeks.find((row) => row.weekStart === weekStart)?.targetMinutes ?? null;
}

/** The weeks of the window and any week the changes touch, oldest first. */
export function weekViews(before: readonly Workout[], after: readonly Workout[], context: PlanningContext): WeekTotalsView[] {
  const mondays = new Set<ISODate>([context.weekStart, ...[...before, ...after].map((w) => startOfWeek(w.date))]);
  return [...mondays]
    .sort()
    .map((weekStart) => ({
      weekStart,
      beforeMin: weekMinutes(before, weekStart),
      afterMin: weekMinutes(after, weekStart),
      targetMin: targetFor(context, weekStart),
    }));
}

const isPast = (weekStart: ISODate, today: ISODate): boolean => addDays(weekStart, DAYS_PER_WEEK - 1) < today;

function targetWarning(view: WeekTotalsView): PlanWarning | null {
  const { targetMin: target, beforeMin, afterMin } = view;
  if (target === null || target <= 0) return null;
  const label = `de ${formatMinutes(beforeMin)} a ${formatMinutes(afterMin)}`;
  if (afterMin > target * OVER_TARGET_RATIO && afterMin > beforeMin) {
    return { code: 'over_target', severity: 'fix', date: null, text: `La semana pasaría ${label}, por encima de tu objetivo de ${formatMinutes(target)}.` };
  }
  if (afterMin < target * UNDER_TARGET_RATIO && beforeMin - afterMin > UNDER_TARGET_MIN_REMOVED) {
    return { code: 'under_target', severity: 'note', date: null, text: `La semana quedaría ${label}, lejos de tu objetivo de ${formatMinutes(target)}.` };
  }
  return null;
}

/** The manual hours are a maximum (minutes set for that very week may go over them). */
function maxWarning(view: WeekTotalsView, max: number | null): PlanWarning | null {
  if (max === null || view.targetMin === null) return null;
  const limit = Math.max(max, view.targetMin);
  if (view.afterMin <= limit || view.afterMin <= view.beforeMin) return null;
  const text = `La semana pasaría de ${formatMinutes(view.beforeMin)} a ${formatMinutes(view.afterMin)}, y su máximo son ${formatMinutes(limit)}.`;
  return { code: 'week_over_max', severity: 'fix', date: null, text, excess: view.afterMin - limit };
}

function runCapWarning(view: WeekTotalsView, before: readonly Workout[], after: readonly Workout[], cap: number | null): PlanWarning | null {
  if (cap === null) return null;
  const was = weekRunMinutes(before, view.weekStart);
  const will = weekRunMinutes(after, view.weekStart);
  if (will <= cap || will <= was) return null;
  return {
    code: 'run_cap',
    severity: 'fix',
    date: null,
    text: `La carrera de la semana pasaría de ${formatMinutes(was)} a ${formatMinutes(will)}, por encima del tope de ${formatMinutes(cap)} (sobran ${formatMinutes(will - cap)}).`,
  };
}

/** over_target, under_target and run_cap of the weeks the changes make worse (past weeks are not judged). */
export function volumeWarnings(
  views: readonly WeekTotalsView[],
  before: readonly Workout[],
  after: readonly Workout[],
  context: PlanningContext,
  now: LocalNow,
): PlanWarning[] {
  return views
    .filter((view) => !isPast(view.weekStart, now.date))
    .flatMap((view) => [
      maxWarning(view, context.phase.maxMinutes ?? null) ?? targetWarning(view),
      // The run cap is the current week's: next weeks have their own, which the context does not carry.
      view.weekStart === context.weekStart ? runCapWarning(view, before, after, context.phase.runMaxMinutes) : null,
    ])
    .filter((warning): warning is PlanWarning => warning !== null);
}

/**
 * too_many_days: the changes open more training days than the athlete wants («Sobre ti» › días por semana).
 * A single change is what they have just asked for: told, not corrected.
 */
export function daysWarnings(
  views: readonly WeekTotalsView[],
  before: readonly Workout[],
  after: readonly Workout[],
  changes: number,
  context: PlanningContext,
  now: LocalNow,
): PlanWarning[] {
  const { maxDays } = context.phase;
  if (maxDays === null) return [];
  return views.flatMap(({ weekStart }) => {
    const was = sessionsPerDay(before, weekStart, now.date).length;
    const will = sessionsPerDay(after, weekStart, now.date).length;
    if (isPast(weekStart, now.date) || will <= maxDays || will <= was) return [];
    const text = `La semana del ${dayLabel(weekStart)} tendría ${will} días de entreno, y quieres entrenar ${maxDays} como mucho.`;
    return [{ code: 'too_many_days' as const, severity: changes > 1 ? ('fix' as const) : ('note' as const), date: null, text }];
  });
}
