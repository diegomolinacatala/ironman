/**
 * How the athlete's week is going against their own plan (pure): the line under the strip of Hoy, its sheet and what
 * «Hecho» says after saving. The streak is counted in weeks. What is missing to keep it is only said on a day with a
 * session of the plan still to do (`weekPush`): never on a rest day, whatever was skipped before. A broken streak is not
 * mentioned, and with an injury, an illness or a red day the figures step aside.
 */
import { addDays, startOfWeek } from '@/domain/dates';
import { isUnplanned } from '@/domain/load';
import { countedWeek, keptWeeks, weekStreak, weekTarget } from '@/domain/score';
import type { ISODate, LifeEvent, SharedStreak, WeekStanding, Workout } from '@/domain/types';
import { firstName } from '@/features/social/friendModel';

/** 'off' = injury or illness logged for today; 'easy' = symptoms or a red readiness. */
export type WeekMood = 'ok' | 'easy' | 'off';

/** A streak of one week is not one yet. */
const MIN_STREAK = 2;

export interface WeekProgressInput {
  today: ISODate;
  workouts: readonly Workout[];
  /** Life events that touch this week. */
  events: readonly LifeEvent[];
  /** My own weeks that are over (`week_standings`), any order. */
  past: readonly WeekStanding[];
  /** Symptoms or a red readiness today. */
  takeItEasy: boolean;
}

export interface WeekProgress {
  done: number;
  /** Sessions of the plan this week; the ones missed injured or ill are out. */
  due: number;
  /** Sessions done that make the week count. */
  target: number;
  /** Weeks in a row, this one included as soon as it counts. */
  streak: number;
  kept: { kept: number; of: number };
  /** Last week, only if it counted. */
  last: { done: number; due: number } | null;
  mood: WeekMood;
  /** The next day of this week, today included, with a session still to do, and how many are left from it. */
  next: { date: ISODate; left: number } | null;
  /** Not reaching the target ends the streak: the forgiven week is already spent. */
  breaks: boolean;
}

export const isOff = (events: readonly LifeEvent[], date: ISODate) =>
  events.some((e) => (e.kind === 'injury' || e.kind === 'illness') && e.startDate <= date && date <= e.endDate);

/** A session of this week's plan: the same ones the league counts. */
function counts(w: Workout, weekStart: ISODate): boolean {
  return w.date >= weekStart && w.date <= addDays(weekStart, 6) && w.sport !== 'rest' && !isUnplanned(w);
}

export function weekProgress({ today, workouts, events, past, takeItEasy }: WeekProgressInput): WeekProgress {
  const weekStart = startOfWeek(today);
  const lastWeek = addDays(weekStart, -7);
  const plan = workouts.filter((w) => counts(w, weekStart) && (w.status === 'completed' || !isOff(events, w.date)));
  const done = plan.filter((w) => w.status === 'completed').length;
  const due = plan.length;
  const target = weekTarget(due);
  const before = weekStreak(past, lastWeek);
  const todo = plan.filter((w) => w.status === 'planned' && w.date >= today);
  const date = todo.reduce<ISODate | null>((first, w) => (first === null || w.date < first ? w.date : first), null);
  // This week as it would stand in the ranking if nothing else were done.
  const me = past[0]?.profile;
  const missed = me ? [...past, { profile: me, weekStart, planned: due, completed: done, excused: 0, excusedDays: 0, avgScore: null }] : past;
  return {
    done,
    due,
    target,
    streak: before + (due > 0 && done >= target ? 1 : 0),
    kept: keptWeeks(past),
    last: countedWeek(past.find((w) => w.weekStart === lastWeek)),
    mood: isOff(events, today) ? 'off' : takeItEasy ? 'easy' : 'ok',
    next: date ? { date, left: todo.length } : null,
    breaks: weekStreak(missed, weekStart) < before,
  };
}

export function sessionsThisWeek(n: number): string {
  return n === 1 ? '1 sesión esta semana' : `${n} sesiones esta semana`;
}

export function streakText(streak: number): string | null {
  return streak >= MIN_STREAK ? `${streak} semanas seguidas` : null;
}

/**
 * «Te falta 1» and «Tu racha peligra», for the next day with a session of the plan; null when there is nothing true or
 * useful to say: enough done, out of reach, the start of the week, or no streak that would end. A streak with a friend
 * goes first; frozen by either of the two, it is not at risk.
 */
export function weekPush(p: WeekProgress, streaks: readonly SharedStreak[]): { date: ISODate; text: string } | null {
  if (p.mood !== 'ok' || !p.next) return null;
  const { date, left } = p.next;
  const need = p.target - p.done;
  if (need < 1 || need > left) return null;
  if (need === left && left < p.due) {
    const missing = need === 1 ? 'te falta 1 sesión' : `te faltan ${need} sesiones`;
    const [shared] = streaks.filter((s) => s.status === 'active' && s.weeks > 0 && s.mine === 'open' && s.theirs !== 'paused').sort((a, b) => b.weeks - a.weeks);
    if (shared) return { date, text: `Tu racha con ${firstName(shared.friendName)} peligra: ${missing}` };
    if (p.breaks && p.streak >= MIN_STREAK) return { date, text: `Tu racha de ${p.streak} semanas peligra: ${missing}` };
  }
  return need === 1 ? { date, text: 'Te falta 1 sesión para cumplir la semana' } : null;
}

export interface WeekLineText {
  text: string;
  /** The week already counts. */
  met: boolean;
}

/** The line under the week strip, or null when there is nothing to say. */
export function weekLine(p: WeekProgress, today: ISODate, streaks: readonly SharedStreak[] = []): WeekLineText | null {
  const push = weekPush(p, streaks);
  if (push?.date === today) return { text: push.text, met: false };
  const streak = streakText(p.streak);
  const line = (text: string, met = false): WeekLineText => ({ text: streak ? `${text} · ${streak}` : text, met });
  if (p.mood === 'off') return streak ? line('En pausa') : null;
  if (p.mood === 'easy') return p.done > 0 ? { text: `${p.done} ${p.done === 1 ? 'hecha' : 'hechas'} esta semana`, met: false } : null;
  if (p.done === 0 && p.last && today === startOfWeek(today)) return line(`Semana pasada: ${p.last.done} de ${p.last.due}`);
  if (p.due === 0) return null;
  if (p.done === 0) return line(sessionsThisWeek(p.due));
  return line(`${p.done} de ${p.due} sesiones`, p.done >= p.target);
}

export interface WeekClose {
  title: string;
  value: string;
  label: string;
}

/** What «Hecho» adds after saving `saved`; null = just «Hecho» (off the plan, another week, already done before, injured, ill or tired). */
export function weekClose(p: WeekProgress | null, saved: Workout, today: ISODate, wasDone: boolean): WeekClose | null {
  if (!p || p.mood !== 'ok' || wasDone || !counts(saved, startOfWeek(today))) return null;
  // Said once: with the session that gets there, not with the ones after it.
  const reached = p.done === p.target;
  return {
    title: reached ? 'Semana cumplida' : 'Hecho',
    value: `${p.done} de ${p.due}`,
    label: (reached ? streakText(p.streak) : null) ?? 'sesiones esta semana',
  };
}
