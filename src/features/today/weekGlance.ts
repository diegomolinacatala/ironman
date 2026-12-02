/** "Tu semana" on Hoy (pure, unit-tested): one column per day and a one-line total. */
import { addDays, formatDuration } from '@/domain/dates';
import type { ISODate, Sport, Weekday, Workout } from '@/domain/types';

export interface GlanceBlock {
  sport: Sport;
  minutes: number;
  done: boolean;
  skipped: boolean;
}

export interface GlanceDay {
  date: ISODate;
  weekday: Weekday;
  isToday: boolean;
  isPast: boolean;
  blocks: GlanceBlock[];
  minutes: number;
}

export interface WeekGlance {
  days: GlanceDay[];
  plannedSessions: number;
  doneSessions: number;
  plannedMinutes: number;
  doneMinutes: number;
  /** Biggest day of the week (minutes), to scale the columns. */
  maxMinutes: number;
}

function isTraining(w: Workout): boolean {
  return w.sport !== 'rest';
}

export function weekGlance(workouts: readonly Workout[], weekStart: ISODate, today: ISODate): WeekGlance {
  const days: GlanceDay[] = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(weekStart, i);
    const blocks = workouts
      .filter((w) => w.date === date && isTraining(w))
      .map((w) => ({ sport: w.sport, minutes: w.durationMin, done: w.status === 'completed', skipped: w.status === 'skipped' }));
    return {
      date,
      weekday: i as Weekday,
      isToday: date === today,
      isPast: date < today,
      blocks,
      minutes: blocks.filter((b) => !b.skipped).reduce((sum, b) => sum + b.minutes, 0),
    };
  });
  const all = days.flatMap((d) => d.blocks).filter((b) => !b.skipped);
  const done = all.filter((b) => b.done);
  return {
    days,
    plannedSessions: all.length,
    doneSessions: done.length,
    plannedMinutes: all.reduce((sum, b) => sum + b.minutes, 0),
    doneMinutes: done.reduce((sum, b) => sum + b.minutes, 0),
    maxMinutes: Math.max(0, ...days.map((d) => d.minutes)),
  };
}

/** "3 de 6 sesiones · 4h10 de 8h30" (or "Semana sin sesiones"). */
export function glanceSummary(glance: Pick<WeekGlance, 'plannedSessions' | 'doneSessions' | 'plannedMinutes' | 'doneMinutes'>): string {
  if (glance.plannedSessions === 0) return 'Semana sin sesiones';
  const sessions = `${glance.doneSessions} de ${glance.plannedSessions} ${glance.plannedSessions === 1 ? 'sesión' : 'sesiones'}`;
  return `${sessions} · ${formatDuration(glance.doneMinutes)} de ${formatDuration(glance.plannedMinutes)}`;
}
