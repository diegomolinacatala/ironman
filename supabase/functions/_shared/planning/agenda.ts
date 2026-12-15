/**
 * The athlete's agenda, day by day, computed by code (docs/COACH.md §4.1): the
 * relative label of every day («ayer», «el jueves de la semana que viene»),
 * its sessions with their times, the quedadas that have no workout of the
 * athlete linked, the busy intervals and the free slots. Everything is in the
 * athlete's local time; nothing here is left for the model to work out.
 */
import { addDays, datesBetween, diffDays, minutesToTime, startOfWeek, timeToMinutes, weekdayOf, WEEKDAYS_ES } from '../dates.ts';
import type { ISODate, ISOTime, Intensity, Sport, UUID, WorkoutStatus } from '../types.ts';
import type { JointView, PlanningContext } from './context.ts';
import { isHardDay, workoutHardPoints } from './domain/hardness.ts';
import type { WorkoutView } from './workout-view.ts';

/** The athlete's wall clock (profile timezone), never UTC. */
export interface LocalNow {
  date: ISODate;
  time: ISOTime;
}

const MONTHS_ES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'] as const;
const NEAR_DAYS: Readonly<Record<number, string>> = { [-2]: 'anteayer', [-1]: 'ayer', 0: 'hoy', 1: 'mañana', 2: 'pasado mañana' };
const DAYS_PER_WEEK = 7;

/** «jueves 17 dic» */
export function dayLabel(date: ISODate): string {
  const month = MONTHS_ES[Number(date.slice(5, 7)) - 1];
  return `${WEEKDAYS_ES[weekdayOf(date)]} ${Number(date.slice(8, 10))} ${month}`;
}

/**
 * «ayer», «hoy», «mañana», «pasado mañana», «el jueves», «el jueves de la semana que viene»,
 * «el lunes pasado»; beyond that the date itself («el jueves 14 ene»). Weeks run Monday to Sunday.
 */
export function relativeDay(date: ISODate, today: ISODate): string {
  const diff = diffDays(date, today);
  const near = NEAR_DAYS[diff];
  if (near) return near;
  const name = WEEKDAYS_ES[weekdayOf(date)];
  const weeks = diffDays(startOfWeek(date), startOfWeek(today)) / DAYS_PER_WEEK;
  if (diff < 0) {
    if (diff >= -DAYS_PER_WEEK) return `el ${name} pasado`;
    return weeks === -1 ? `el ${name} de la semana pasada` : `el ${dayLabel(date)}`;
  }
  if (weeks === 0) return `el ${name}`;
  return weeks === 1 ? `el ${name} de la semana que viene` : `el ${dayLabel(date)}`;
}

export interface AgendaSession {
  id: UUID;
  startTime: ISOTime | null;
  endTime: ISOTime | null;
  sport: Sport;
  title: string;
  durationMin: number;
  intensity: Intensity;
  status: WorkoutStatus;
  isKey: boolean;
  imported: boolean;
  hard: boolean;
  /** Friends doing it with the athlete (quedada). */
  partners: string[];
  jointSessionId: UUID | null;
  targets: string | null;
  planVsDone: string | null;
  /** What was really done (duration, distance, pace, HR), for completed sessions; null otherwise. */
  doneSummary: string | null;
}

/** Only the quedadas WITHOUT a workout of the athlete linked. */
export interface AgendaQuedada {
  id: UUID;
  title: string;
  sport: Sport;
  startTime: ISOTime | null;
  durationMin: number;
  myStatus: 'invited' | 'accepted' | 'declined';
  partners: { name: string; status: string }[];
}

export interface FreeSlot {
  start: ISOTime;
  end: ISOTime;
  minutes: number;
}

export interface AgendaDay {
  date: ISODate;
  weekday: string;
  relative: string;
  past: boolean;
  sessions: AgendaSession[];
  quedadas: AgendaQuedada[];
  busy: { start: ISOTime; end: ISOTime }[];
  /** Slots ≥ 45 min between 06:00 and 22:00, minus busy intervals and timed sessions; today, from now. */
  free: FreeSlot[];
  plannedMin: number;
  hard: boolean;
}

const FREE_FROM = timeToMinutes('06:00');
const FREE_UNTIL = timeToMinutes('22:00');
const MIN_FREE_SLOT_MIN = 45;

interface Interval {
  start: number;
  end: number;
}

/** Gaps of at least 45 minutes in [from, 22:00] that no interval takes. */
function freeSlots(taken: readonly Interval[], from: number): FreeSlot[] {
  const slots: FreeSlot[] = [];
  let cursor = Math.max(FREE_FROM, from);
  const push = (end: number): void => {
    const slotEnd = Math.min(end, FREE_UNTIL);
    if (slotEnd - cursor >= MIN_FREE_SLOT_MIN) slots.push({ start: minutesToTime(cursor), end: minutesToTime(slotEnd), minutes: slotEnd - cursor });
  };
  for (const block of [...taken].sort((a, b) => a.start - b.start)) {
    push(block.start);
    cursor = Math.max(cursor, block.end);
  }
  push(FREE_UNTIL);
  return slots;
}

function sessionOf(w: WorkoutView): AgendaSession {
  const start = w.startTime ? timeToMinutes(w.startTime) : null;
  return {
    id: w.id,
    startTime: w.startTime,
    endTime: start === null ? null : minutesToTime(start + w.durationMin),
    sport: w.sport,
    title: w.title,
    durationMin: w.durationMin,
    intensity: w.intensity,
    status: w.status,
    isKey: w.isKey,
    imported: w.imported === true,
    hard: w.status !== 'skipped' && isHardDay(workoutHardPoints(w)),
    partners: w.partners ?? [],
    jointSessionId: w.jointSessionId,
    targets: w.targets ?? null,
    planVsDone: w.planVsDone ?? null,
    doneSummary: w.doneSummary ?? null,
  };
}

/** Untimed sessions first, then by start time (the order the day reads in). */
const bySlot = (a: AgendaSession, b: AgendaSession): number => (a.startTime ?? '').localeCompare(b.startTime ?? '');

function quedadaOf(j: JointView): AgendaQuedada | null {
  if (j.myWorkoutId !== null || j.myStatus === null || j.status === 'cancelled') return null;
  return { id: j.id, title: j.title, sport: j.sport, startTime: j.startTime, durationMin: j.durationMin, myStatus: j.myStatus, partners: j.partners };
}

const timedInterval = (startTime: ISOTime | null, durationMin: number): Interval | null =>
  startTime === null ? null : { start: timeToMinutes(startTime), end: timeToMinutes(startTime) + durationMin };

/** What takes the athlete's time that day: busy blocks, timed sessions (not skipped) and quedadas already accepted. */
function takenIntervals(day: Pick<AgendaDay, 'sessions' | 'quedadas' | 'busy'>): Interval[] {
  const sessions = day.sessions.filter((s) => s.status !== 'skipped').map((s) => timedInterval(s.startTime, s.durationMin));
  const quedadas = day.quedadas.filter((q) => q.myStatus === 'accepted').map((q) => timedInterval(q.startTime, q.durationMin));
  const busy = day.busy.map((b): Interval => ({ start: timeToMinutes(b.start), end: timeToMinutes(b.end) }));
  return [...busy, ...sessions, ...quedadas].filter((i): i is Interval => i !== null);
}

function dayOf(context: Omit<PlanningContext, 'agenda'>, now: LocalNow, date: ISODate, workouts: readonly WorkoutView[]): AgendaDay {
  const past = date < now.date;
  const sessions = workouts.filter((w) => w.date === date).map(sessionOf).sort(bySlot);
  const quedadas = context.jointSessions.filter((j) => j.date === date).map(quedadaOf).filter((q): q is AgendaQuedada => q !== null);
  const busy = context.busy.filter((b) => b.date === date).map((b) => ({ start: b.start, end: b.end }));
  const counted = workouts.filter((w) => w.date === date && w.status !== 'skipped' && w.sport !== 'rest');
  const points = counted.reduce((sum, w) => sum + workoutHardPoints(w), 0);
  return {
    date,
    weekday: WEEKDAYS_ES[weekdayOf(date)],
    relative: relativeDay(date, now.date),
    past,
    sessions,
    quedadas,
    busy,
    free: past ? [] : freeSlots(takenIntervals({ sessions, quedadas, busy }), date === now.date ? timeToMinutes(now.time) : FREE_FROM),
    plannedMin: counted.reduce((sum, w) => sum + w.durationMin, 0),
    hard: isHardDay(points),
  };
}

/** The days of the context window: the week, plus the next one when the context includes it. */
export function buildAgenda(context: Omit<PlanningContext, 'agenda'>, now: LocalNow): AgendaDay[] {
  const workouts = [...context.week.workouts, ...(context.nextWeek?.workouts ?? [])];
  const last = context.nextWeek ? addDays(context.nextWeek.weekStart, DAYS_PER_WEEK - 1) : context.weekEnd;
  return datesBetween(context.weekStart, last).map((date) => dayOf(context, now, date, workouts));
}
