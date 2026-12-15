/**
 * When may the rules coach act on its own reading of a message? Only when there is ONE possible
 * reading: one session, one day, one change. Anything that smells of a second reading (a person,
 * a condition, "en vez de", two requests in one, a day it cannot place, a quedada that day…)
 * goes to the AI, or to the athlete's Claude when the AI is not there. Pure.
 */
import { diffDays } from '@/domain/dates';
import type { CoachRequest, ISODate, JointSession, PlanChange, Workout } from '@/domain/types';

import { dayRefs, findSession, hasUnplacedDay, listedSports, plain, sportIn, type EditResult } from './coachWords';

/** Long messages are never one clear request. */
export const MAX_CONFIDENT_WORDS = 24;

const WEEKDAYS_AND_MONTHS = new Set([
  'Lunes', 'Martes', 'Miércoles', 'Miercoles', 'Jueves', 'Viernes', 'Sábado', 'Sabado', 'Domingo', 'Hoy', 'Mañana', 'Pasado',
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
]);

/** Plain-text patterns (no accents, lowercase) that mean the message has more than one reading. */
const TRAPS: readonly [string, RegExp][] = [
  ['condición', /\bsi\b|\bsalvo\b|\bsiempre que\b|\bdepende\b|\bquiza|\btal vez\b|\bigual\b|\ba lo mejor\b|\bpor si\b/],
  ['cambio de idea', /\bal final\b|\ben vez de\b|\ben lugar de\b|\bmejor\b|\bfinalmente\b|\bpero\b|\bsin embargo\b|\bya no\b/],
  ['reajuste', /\breajust|\breorganiz|\badapt|\brecoloc|\bredistribu|\brehaz|\bencaja|\ben base a\b|\bsegun\b|\bdespues de\b|\bantes de\b/],
  ['dos peticiones', /\b(?:y|e|ademas|tambien|luego|despues|ademas de)\s+(?:quita|quitame|mueve|mueveme|pasa|pasame|pon|ponme|cambia|cambiame|borra|elimina|cancela|anade|anademe|reajust|reorganiz|ajusta|ajustame|adapta)/],
  ['tiempo verbal', /\bayer\b|\banteayer\b|\bhe (?:hecho|entrenado|movido|quitado)\b|\bquite\b|\bmovi\b|\bhice\b|\bhabia\b|\btenia\b/],
  ['negación', /\bno (?:quit|mue|pas|borr|cambi|elimin|cancel|pong|toques|hagas)/],
  ['día ambiguo', /\bsemana que viene\b|\b(?:lunes|martes|miercoles|jueves|viernes|sabado|domingo) que viene\b|\bproxim[oa]\b|\bsiguiente\b|\bdentro de\b|\bultim[oa]\b|\botro dia\b|\bel \d{1,2}\b|\bdia \d{1,2}\b|\b\d{1,2}\/\d{1,2}\b|\bfin de semana\b|\bfinde\b/],
  ['pregunta', /\?|^\s*(?:que|como|cuando|cuanto|cual|por que|donde|quien)\b/],
  ['compañía', /\bcon (?:mi|mis|el|la|los|las|un|una)\b/],
];

/** A day word followed by "pasado" ("el jueves pasado") means the past, which the day table cannot place. */
const PAST_DAY_RE = /\b(?:(?:lunes|martes|miercoles|jueves|viernes|sabado|domingo)\s+pasad[oa]|pasad[oa]\s+(?:lunes|martes|miercoles|jueves|viernes|sabado|domingo))\b/;

/** A capitalised word in the middle of a sentence: a person, a place or a brand. */
function hasProperName(message: string): boolean {
  const words = message.trim().split(/\s+/).slice(1);
  return words.some((word) => /^[A-ZÁÉÍÓÚÑ][a-záéíóúñü]{2,}/.test(word) && !WEEKDAYS_AND_MONTHS.has(word.replace(/[^\p{L}]/gu, '')));
}

/** More than one sentence is more than one request. */
function hasSeveralSentences(message: string): boolean {
  return /[.;!]\s+\S/.test(message.trim());
}

/** Why the rules coach must not decide alone on this message, or null when it reads clearly. */
export function ambiguityOf(message: string): string | null {
  const text = plain(message);
  if (text.split(/\s+/).length > MAX_CONFIDENT_WORDS) return 'mensaje largo';
  if (hasSeveralSentences(message)) return 'varias frases';
  if (hasProperName(message)) return 'nombre propio';
  if (PAST_DAY_RE.test(text)) return 'día pasado';
  // "pasado mañana" is a day; other "pasado" words are checked above.
  const trap = TRAPS.find(([, re]) => re.test(text));
  return trap ? trap[0] : null;
}

/** Verbs that ask for one concrete edit of one session. */
const EDIT_VERB_RE = /\b(?:mueve|mueveme|muevela|muevelo|pasa|pasame|pasala|pasalo|pon|ponme|ponla|ponlo|quita|quitame|quitala|quitalo|borra|borrame|elimina|cancela|cambia|cambiame|cambiala|cambialo|adelanta|retrasa|traslada)\b/;

export function asksForOneEdit(message: string): boolean {
  return EDIT_VERB_RE.test(plain(message));
}

function datesOf(change: PlanChange, workouts: readonly Workout[]): ISODate[] {
  if (change.op === 'add') return [change.workout.date];
  const target = workouts.find((w) => w.id === change.workoutId);
  const own = target ? [target.date] : [];
  if (change.op === 'move') return [...own, change.toDate];
  if (change.op === 'update') return [...own, ...(change.patch.date ? [change.patch.date] : [])];
  return own;
}

/** A quedada (or a session shared with a friend) on any of the days: it is a promise to someone else. */
export function touchesQuedada(
  changes: readonly PlanChange[],
  workouts: readonly Workout[],
  jointSessions: readonly Pick<JointSession, 'date' | 'status'>[],
): boolean {
  const days = new Set(changes.flatMap((c) => datesOf(c, workouts)));
  const linked = changes.some((c) => c.op !== 'add' && workouts.find((w) => w.id === c.workoutId)?.jointSessionId);
  if (linked) return true;
  if (jointSessions.some((j) => j.status !== 'cancelled' && days.has(j.date))) return true;
  return workouts.some((w) => w.jointSessionId && days.has(w.date));
}

/** Days the message names: more than two cannot be one change. */
function namesTooManyDays(message: string, today: ISODate): boolean {
  return dayRefs(message, today).length > 2;
}

export interface CertaintyInput {
  message: string;
  today: ISODate;
  edit: EditResult;
  workouts: readonly Workout[];
  jointSessions: readonly Pick<JointSession, 'date' | 'status'>[];
  friendIds?: CoachRequest['friendIds'];
}

/**
 * Is this edit the only reading of the message? An explicit edit ("quita…", "mueve…") must give
 * exactly one change on one session; what the athlete tells ("hoy no puedo", "tengo exámenes") may
 * give more, but never with a quedada in the way.
 */
export function isConfidentEdit(input: CertaintyInput): boolean {
  const { message, edit, today } = input;
  if ((input.friendIds?.length ?? 0) > 0) return false;
  if (ambiguityOf(message) || namesTooManyDays(message, today)) return false;
  if (edit.changes.length === 0 && !edit.logEvent) return false;
  if (edit.changes.length > 0 && touchesQuedada(edit.changes, input.workouts, input.jointSessions)) return false;
  if (hasUnplacedDay(message, today)) return false;
  if (asksForOneEdit(message) && !edit.logEvent) return isOneEdit(input);
  return true;
}

const DELETE_VERB_RE = /\b(?:quita|quitame|quitala|quitalo|borra|borrame|elimina|cancela)\b/;

/**
 * One concrete edit of one session. "Quita el rodaje y la natación" is two deletes, one per sport;
 * a move with no day saying which session ("pon la natación el jueves") needs the words to fit one.
 */
function isOneEdit(input: CertaintyInput): boolean {
  const { message, edit, today, workouts } = input;
  const text = plain(message);
  const sports = listedSports(text);
  const several = sports.length >= 2 && DELETE_VERB_RE.test(text);
  const expected = several ? sports.length : 1;
  if (edit.changes.length !== expected || (several && !edit.changes.every((c) => c.op === 'delete'))) return false;
  if (!datesInWindow(edit.changes, workouts, today)) return false;
  return edit.changes[0]?.op !== 'move' || namesOneSession(text, today, workouts);
}

/** A move says which session by its day ("del martes"), or its words fit exactly one. */
function namesOneSession(text: string, today: ISODate, workouts: readonly Workout[]): boolean {
  const refs = dayRefs(text, today);
  if (refs.length >= 2 || refs.some((r) => r.source) || !sportIn(text)) return true;
  const destination = refs[0];
  return findSession({ today, workouts }, destination ? text.slice(0, destination.index) : text, null) !== null;
}

/** A change whose day is in the past or too far away is not what "el jueves" meant. */
function datesInWindow(changes: readonly PlanChange[], workouts: readonly Workout[], today: ISODate): boolean {
  return changes.flatMap((c) => datesOf(c, workouts)).every((d) => diffDays(d, today) >= 0 && diffDays(d, today) <= 6);
}
