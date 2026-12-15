/** The line under a proposal: how the week ends up, and at most one note (pure). Only what the server sent. */
import { diffDays, startOfWeek } from '@/domain/dates';
import type { CoachCheck, ISODate, WeekTotalsView } from '@/domain/types';

/** 340 min → «5 h 40»; 360 → «6 h»; 45 → «45 min». */
export function hoursLabel(minutes: number): string {
  const total = Math.max(0, Math.round(minutes));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${String(m).padStart(2, '0')}`;
}

function weekWord(week: WeekTotalsView, today: ISODate): string {
  const weeks = diffDays(week.weekStart, startOfWeek(today)) / 7;
  if (weeks === 0) return 'esta semana';
  if (weeks === 1) return 'la semana que viene';
  return `la semana del ${Number(week.weekStart.slice(8, 10))}`;
}

function totals(week: WeekTotalsView): string {
  return week.targetMin ? `${hoursLabel(week.afterMin)} de ${hoursLabel(week.targetMin)}` : hoursLabel(week.afterMin);
}

/** Weeks the proposal actually changes, or the first one when it has a target to compare with. */
function interesting(weeks: readonly WeekTotalsView[]): WeekTotalsView[] {
  const changed = weeks.filter((w) => w.afterMin !== w.beforeMin);
  if (changed.length > 0) return changed;
  const first = weeks[0];
  return first?.targetMin ? [first] : [];
}

/** «La semana queda en 5 h 40 de 6 h», or for two weeks «Esta semana queda en 5 h de 6 h; la semana que viene, en 6 h». */
export function weekLine(check: CoachCheck, today: ISODate): string | null {
  const weeks = interesting(check.weeks).slice(0, 2);
  const [first, second] = weeks;
  if (!first) return null;
  if (!second) return `La semana queda en ${totals(first)}`;
  const one = `${weekWord(first, today)} queda en ${totals(first)}`;
  return `${one[0]!.toUpperCase()}${one.slice(1)}; ${weekWord(second, today)}, en ${totals(second)}`;
}

/** The lines to show: the weeks and the first note. Empty when there is nothing to say. */
export function checkLines(check: CoachCheck | undefined, today: ISODate): string[] {
  if (!check) return [];
  const week = weekLine(check, today);
  const note = check.notes[0]?.trim();
  return [week, note ? note : null].filter((line): line is string => line !== null);
}
