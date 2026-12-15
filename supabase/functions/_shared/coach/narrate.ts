/**
 * The safe version of the reply, written by code from the validated changes
 * (docs/COACH.md §4.7): used when the model's text still does not match them
 * after the repair. It states what is proposed, what could not be done and why,
 * and how the week ends up. Spanish of Spain. Pure.
 */
import { relativeDay } from '../planning/agenda.ts';
import type { WeekTotalsView } from '../planning/week-check.ts';
import type { ISODate, PlanChange, Workout } from '../types.ts';
import { minutesText, ZONE_ES } from './dossier-format.ts';
import type { BusyInfo } from './busy-slots.ts';

/** A requested change that could not be prepared: what it was and why. */
export interface DroppedChange {
  /** «pasar «Rodaje suave» al jueves». */
  text: string;
  /** «esa fecha no existe». */
  reason: string;
  /** What the model should do instead (repair message only; never shown to the athlete). */
  hint?: string;
  /** The hour asked for was busy: where the session does fit (the reply is written from it). */
  busy?: BusyInfo;
}

const MAX_LISTED = 5;

/** «el jueves» → «del jueves»; «hoy» → «de hoy»; «mañana» → «de mañana». */
export function deDay(relative: string): string {
  return relative.startsWith('el ') ? `del ${relative.slice(3)}` : `de ${relative}`;
}

/** «el jueves» → «al jueves»; «hoy»/«mañana» → «para hoy»/«para mañana». */
export function aDay(relative: string): string {
  return relative.startsWith('el ') ? `al ${relative.slice(3)}` : `para ${relative}`;
}

const quoted = (title: string): string => `«${title}»`;

function lookup(workouts: readonly Workout[], id: string): Workout | undefined {
  return workouts.find((w) => w.id === id);
}

/** One change as an infinitive phrase («quitar «Rodaje» del jueves»); `brief` names an update without its fields. */
export function describeChange(change: PlanChange, workouts: readonly Workout[], today: ISODate, brief = false): string {
  if (change.op === 'add') {
    const w = change.workout;
    const time = w.startTime ? ` a las ${w.startTime}` : '';
    return `añadir ${quoted(w.title)} (${Math.round(w.durationMin)}') ${aDay(relativeDay(w.date, today))}${time}`;
  }
  const target = lookup(workouts, change.workoutId);
  const name = target ? quoted(target.title) : 'una sesión';
  const from = target ? ` ${deDay(relativeDay(target.date, today))}` : '';
  if (change.op === 'delete') return `quitar ${name}${from}`;
  if (change.op === 'move') {
    const time = change.toStartTime ? ` a las ${change.toStartTime}` : '';
    return `pasar ${name}${from} ${aDay(relativeDay(change.toDate, today))}${time}`;
  }
  if (brief) return `cambiar ${name}${from}`;
  const p = change.patch;
  const what = [
    p.date ? aDay(relativeDay(p.date, today)) : '',
    p.startTime ? `a las ${p.startTime}` : '',
    p.durationMin !== undefined ? `a ${Math.round(p.durationMin)}'` : '',
    p.intensity ? `en ${ZONE_ES[p.intensity]}` : '',
    p.title ? `como ${quoted(p.title)}` : '',
  ].filter(Boolean);
  return `cambiar ${name}${from}${what.length > 0 ? ` (${what.join(', ')})` : ''}`;
}

function joinList(items: readonly string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} y ${items[items.length - 1]}`;
}

/** «Te propongo quitar «Rodaje de vuelta» del jueves y pasar la bici al viernes.» */
export function narrateChanges(changes: readonly PlanChange[], workouts: readonly Workout[], today: ISODate): string {
  if (changes.length === 0) return '';
  const listed = changes.slice(0, MAX_LISTED).map((c) => describeChange(c, workouts, today));
  const rest = changes.length - listed.length;
  return `Te propongo ${joinList(rest > 0 ? [...listed, `${rest} cambio${rest === 1 ? '' : 's'} más`] : listed)}.`;
}

/** «No he podido pasar «Rodaje suave» al jueves: esa fecha no existe.» */
export function narrateDropped(dropped: readonly DroppedChange[]): string {
  return dropped
    .slice(0, MAX_LISTED)
    .map((d) => `No he podido ${d.text}: ${d.reason}.`)
    .join(' ');
}

/** «La semana queda en 5 h 40 de 6 h.» for the week of `weekStart`; says so when that is already on target (±10 %). Empty without a target. */
export function weekLine(weeks: readonly WeekTotalsView[], weekStart: ISODate): string {
  const week = weeks.find((w) => w.weekStart === weekStart) ?? weeks[0];
  if (!week || week.targetMin === null || week.targetMin <= 0) return '';
  const ratio = week.afterMin / week.targetMin;
  const settled = ratio >= 0.9 && ratio <= 1.1 ? ', así que no hace falta tocar nada más' : '';
  return `La semana queda en ${minutesText(week.afterMin)} de ${minutesText(week.targetMin)}${settled}.`;
}
