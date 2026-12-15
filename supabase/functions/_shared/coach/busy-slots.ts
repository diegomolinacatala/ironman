/**
 * Free hours for a session the athlete asked to put at a busy hour (docs/COACH.md
 * §4.6): «Mañana a las 17:00 tienes algo en el calendario. Te cabe a las 07:00 o
 * a las 20:00.» Code finds them (the model does not see the calendar well enough
 * to), and they become the quick answers. Pure.
 */
import { timeToMinutes } from '../dates.ts';
import type { PlanningContext } from '../planning/context.ts';
import type { ISODate, Workout } from '../types.ts';

const STEP_MIN = 30;
/** Earliest start and latest end of a session an athlete would accept. */
const DAY_START_MIN = 6 * 60;
const DAY_END_MIN = 22 * 60;
const MAX_SLOTS = 2;

export interface BusyInfo {
  date: ISODate;
  /** The hour that was asked for (HH:mm). */
  time: string;
  /** Hours (HH:mm) where the session fits, closest to the one asked for first. */
  slots: string[];
}

const clock = (minutes: number): string => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

/** Start times on `date` where `durationMin` fits between the calendar's busy blocks and the other sessions. */
export function freeStarts(date: ISODate, durationMin: number, requested: string, context: PlanningContext, others: readonly Workout[]): string[] {
  const taken = [
    ...context.busy.filter((b) => b.date === date).map((b) => ({ from: timeToMinutes(b.start), to: timeToMinutes(b.end) })),
    ...others.filter((w) => w.date === date && w.startTime && w.status !== 'skipped' && w.sport !== 'rest').map((w) => ({ from: timeToMinutes(w.startTime as string), to: timeToMinutes(w.startTime as string) + w.durationMin })),
  ];
  const wanted = timeToMinutes(requested);
  const fits: number[] = [];
  for (let start = DAY_START_MIN; start + durationMin <= DAY_END_MIN; start += STEP_MIN) {
    if (!taken.some((t) => t.from < start + durationMin && t.to > start)) fits.push(start);
  }
  const before = fits.filter((s) => s <= wanted).sort((a, b) => b - a)[0];
  const after = fits.filter((s) => s > wanted).sort((a, b) => a - b)[0];
  const chosen = [before, after].filter((s): s is number => s !== undefined);
  const closest = chosen.length >= MAX_SLOTS ? chosen : [...chosen, ...fits.filter((s) => !chosen.includes(s)).sort((a, b) => Math.abs(a - wanted) - Math.abs(b - wanted))].slice(0, MAX_SLOTS);
  return closest.sort((a, b) => a - b).map(clock);
}

/** «Mañana a las 17:00 tienes algo en el calendario. Te cabe a las 07:00 o a las 20:00.» */
export function busyText(info: BusyInfo, dayText: string): string {
  const head = `${dayText.charAt(0).toUpperCase()}${dayText.slice(1)} a las ${info.time} tienes algo en el calendario.`;
  if (info.slots.length === 0) return `${head} No encuentro hueco ese día para la sesión: dime otro día.`;
  return `${head} Te cabe ${info.slots.map((s) => `a las ${s}`).join(' o ')}.`;
}

/** The quick answers: «A las 20:00». */
export const busyOptions = (info: BusyInfo): string[] => info.slots.map((s) => `A las ${s}`);
