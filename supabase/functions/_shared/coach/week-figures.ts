/**
 * «¿Cuánto llevo entrenado esta semana y cuánto me queda?» (docs/COACH.md §4.9):
 * the answer is a sum, so code does it. A small model answered 2 h 30 when 40
 * minutes were done: it read the run of the whole week, done and planned, as
 * training done. The figures go to the model already added up, and if its text
 * does not give both, code writes the answer. Pure.
 */
import { addDays, startOfWeek } from '../dates.ts';
import type { PlanningContext } from '../planning/context.ts';
import type { Sport, Workout } from '../types.ts';
import { minutesText } from './dossier-format.ts';

export interface WeekFigures {
  sport: Sport | null;
  doneMin: number;
  doneSessions: number;
  leftMin: number;
  leftSessions: number;
}

const plain = (text: string): string => text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');

const AMOUNT_RE = /\bcuant[oa]s?\b/;
/** What is done or left of the training: «llevo», «he entrenado», «me queda». */
const PROGRESS_RE = /\b(?:llevo|llevamos|he\s+(?:entrenado|hecho|corrido|nadado|pedaleado)|me\s+(?:queda|quedan|falta|faltan)|tengo\s+hech[oa]s?)\b/;
/** Another stretch of time, another unit or a race: not this sum. */
const OTHER_RE = /\b(?:mes|meses|ano|temporada|semana\s+pasada|semanas|semana\s+que\s+viene|proxima\s+semana|ayer|hoy|manana|dias?|carrera|maraton|ironman|objetivo|test|km|kilometros|metros|dorm\w*|sueno|pulso|peso|kilos)\b/;
const TRAINING_RE = /\b(?:semana|entren\w*|horas|minutos|volumen|corr\w*|nad\w*|bici\w*|pedale\w*|fuerza)\b/;
const SPORTS: readonly { sport: Sport; re: RegExp }[] = [
  { sport: 'run', re: /\b(?:corr\w+|a\s+pie)\b/ },
  { sport: 'bike', re: /\b(?:bici\w*|pedale\w*|rodillo)\b/ },
  { sport: 'swim', re: /\b(?:nad\w+|natacion|piscina)\b/ },
  { sport: 'strength', re: /\b(?:fuerza|gimnasio)\b/ },
];
const SPORT_TEXT: Partial<Record<Sport, string>> = { run: ' de carrera', bike: ' de bici', swim: ' de natación', strength: ' de fuerza' };

/** Does the message ask how much is done or left this week? */
export function asksWeekFigures(message: string | undefined): boolean {
  const text = plain(message ?? '');
  return AMOUNT_RE.test(text) && PROGRESS_RE.test(text) && TRAINING_RE.test(text) && !OTHER_RE.test(text);
}

/** The sums of the current week; null when the message does not ask for them or the window is another week. */
export function weekFigures(message: string | undefined, context: Pick<PlanningContext, 'today' | 'weekStart'>, workouts: readonly Workout[]): WeekFigures | null {
  const monday = startOfWeek(context.today);
  if (!asksWeekFigures(message) || context.weekStart !== monday) return null;
  const named = SPORTS.filter((s) => s.re.test(plain(message ?? '')));
  const sport = named.length === 1 ? named[0].sport : null;
  const mine = workouts.filter((w) => w.sport !== 'rest' && w.date >= monday && w.date <= addDays(monday, 6) && (sport === null || w.sport === sport));
  const done = mine.filter((w) => w.status === 'completed');
  const left = mine.filter((w) => w.status === 'planned' && w.date >= context.today);
  return {
    sport,
    doneMin: Math.round(done.reduce((sum, w) => sum + (w.completed?.durationMin ?? w.durationMin), 0)),
    doneSessions: done.length,
    leftMin: Math.round(left.reduce((sum, w) => sum + w.durationMin, 0)),
    leftSessions: left.length,
  };
}

const sessions = (n: number): string => `${n} ${n === 1 ? 'sesión' : 'sesiones'}`;

/** The answer itself: used when the model's text does not give both sums. */
export function weekFiguresText(f: WeekFigures): string {
  const of = f.sport ? (SPORT_TEXT[f.sport] ?? '') : '';
  const done = f.doneSessions > 0 ? `Esta semana llevas ${minutesText(f.doneMin)}${of} en ${sessions(f.doneSessions)}.` : `Esta semana todavía no tienes ninguna sesión${of} hecha.`;
  const left = f.leftSessions > 0 ? `Te quedan ${minutesText(f.leftMin)} en ${sessions(f.leftSessions)} del plan.` : `No te queda ninguna sesión${of} en el plan de esta semana.`;
  return `${done} ${left}`;
}

export const weekFiguresDirective = (f: WeekFigures): string => `CUENTAS DE LA SEMANA, ya sumadas: ${weekFiguresText(f)} Di esas dos cifras tal cual en reply; no sumes nada ni uses el tope de carrera. changes vacío.`;

const DURATION_RE = /(\d+)\s*(?:h|horas?)\b(?:\s*(?:y\s+)?(\d{1,2})(?:\s*(?:min\w*|')|(?!\s*\d*\s*(?:ses|h\b))(?=\D|$)))?|(\d+)\s*(?:min\w*|')/g;
const NONE_RE = /\b(?:nada|ningun[ao]?|todavia\s+no|aun\s+no|cero)\b/;

/** Does the text give both sums, what is done and what is left («40 min», «1 h 20», «80 minutos»)? */
export function saysFigures(reply: string, f: WeekFigures): boolean {
  const text = plain(reply);
  const said = new Set([...text.matchAll(DURATION_RE)].map((m) => (m[3] ? Number(m[3]) : Number(m[1]) * 60 + Number(m[2] ?? 0))));
  return [f.doneMin, f.leftMin].every((minutes) => (minutes === 0 ? NONE_RE.test(text) : said.has(minutes)));
}
