/** The week strip of Hoy (pure, unit-tested): seven days, each with up to three sport dots. */
import { addDays } from '@/domain/dates';
import type { ISODate, Sport, Workout } from '@/domain/types';

export const MAX_DOTS = 3;

const LETTERS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'] as const;
const WEEKDAYS = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'] as const;

export interface StripDot {
  sport: Sport;
  /** Filled dot = done. */
  done: boolean;
}

export interface StripDay {
  date: ISODate;
  letter: string;
  /** Day of the month. */
  number: number;
  weekday: string;
  isToday: boolean;
  dots: StripDot[];
  /** Training sessions of the day (rest and skipped ones excluded). */
  sessions: number;
}

/** Monday to Sunday of the week starting `weekStart`. Rest and skipped sessions draw no dot. */
export function stripDays(workouts: readonly Workout[], weekStart: ISODate, today: ISODate): StripDay[] {
  return LETTERS.map((letter, i) => {
    const date = addDays(weekStart, i);
    const training = workouts.filter((w) => w.date === date && w.sport !== 'rest' && w.status !== 'skipped');
    return {
      date,
      letter,
      number: Number.parseInt(date.slice(8, 10), 10),
      weekday: WEEKDAYS[i] ?? '',
      isToday: date === today,
      dots: training.slice(0, MAX_DOTS).map((w) => ({ sport: w.sport, done: w.status === 'completed' })),
      sessions: training.length,
    };
  });
}

/** Screen-reader sentence of a day: «martes 15, 2 sesiones, hoy». */
export function stripDayLabel(day: StripDay): string {
  const sessions = day.sessions === 0 ? 'sin sesiones' : day.sessions === 1 ? '1 sesión' : `${day.sessions} sesiones`;
  return `${day.weekday} ${day.number}, ${sessions}${day.isToday ? ', hoy' : ''}`;
}
