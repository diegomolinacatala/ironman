/**
 * «Quita la de mañana» with two sessions planned tomorrow (docs/COACH.md §4.4):
 * a small model deletes both. When the message points at ONE session of a day
 * and nothing in it (sport, title, time, the conversation) tells which of the
 * day's planned sessions it is, code detects it, hands the model the candidates
 * and, if the model still touches more than one, asks the athlete itself. Pure.
 */
import { relativeDay } from '../planning/agenda.ts';
import type { AgendaSession } from '../planning/agenda.ts';
import type { PlanningContext } from '../planning/context.ts';
import type { ISODate, PlanChange, Sport, UUID } from '../types.ts';
import { MAX_OPTION_CHARS } from './output.ts';
import type { ShortIds } from './short-ids.ts';
import { resolveDates } from './when.ts';

export interface AmbiguousCandidate {
  id: UUID;
  short: string;
  title: string;
  startTime: string | null;
  /** Quick answer the athlete can tap (the title, clipped). */
  option: string;
}

export interface Ambiguity {
  date: ISODate;
  /** «mañana», «el jueves». */
  relative: string;
  candidates: AmbiguousCandidate[];
}

const plain = (text: string): string => text.toLowerCase().replace(/[áàä]/g, 'a').replace(/[éèë]/g, 'e').replace(/[íìï]/g, 'i').replace(/[óòö]/g, 'o').replace(/[úùü]/g, 'u').replace(/ñ/g, 'n');

const DAY_WORDS = 'hoy|manana|pasado\\s+manana|lunes|martes|miercoles|jueves|viernes|sabado|domingo';
/** «la de mañana», «la sesión del jueves», «el entreno de hoy»: ONE session of a day. */
const SINGULAR_RE = new RegExp(`\\b(?:la|el|esa|ese)\\s+(?:(?:sesion|entreno|entrenamiento|actividad)\\s+)?(?:de|del|que\\s+(?:tengo|hay|toca))\\s+(?:${DAY_WORDS})\\b`);
/** «la mía», «la que tenía yo»: the athlete's own session, not a quedada. */
const OWN_RE = /\b(?:la\s+mia|el\s+mio|la\s+que\s+tenia(?:\s+yo)?|mi\s+(?:sesion|entreno|entrenamiento))\b/;

const SPORT_WORDS: Readonly<Record<Sport, RegExp>> = {
  swim: /\b(?:nata\w*|nad[ao]\w*|piscina)\b/,
  bike: /\b(?:bici\w*|rodillo|ciclismo|pedal\w*)\b/,
  run: /\b(?:carrera|corre\w*|corro|rodaje|trote|series|tirada)\b/,
  strength: /\b(?:fuerza|gimnasio|pesas|gym)\b/,
  brick: /\bbrick\b/,
  mobility: /\b(?:movilidad|estiramiento\w*|yoga)\b/,
  other: /\botr[oa]s?\b(?!\s+dia)/,
  rest: /\bdescanso\b/,
};

const STOP = new Set(['de', 'del', 'la', 'el', 'con', 'para', 'suave', 'corto', 'larga', 'largo']);

function titleWords(title: string): string[] {
  return plain(title).split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && !STOP.has(w));
}

const hourOf = (time: string | null): number | null => (time ? Number(time.slice(0, 2)) : null);

function byTimeOfDay(text: string, candidates: readonly AmbiguousCandidate[]): AmbiguousCandidate[] | null {
  const exact = /\b(?:a\s+)?las\s+(\d{1,2})(?::\d{2})?\b/.exec(text);
  if (exact) return candidates.filter((c) => hourOf(c.startTime) === Number(exact[1]));
  const part = /\b(?:por|de)\s+la\s+(manana|tarde|noche)\b/.exec(text)?.[1];
  if (!part) return null;
  const inPart = (h: number): boolean => (part === 'manana' ? h < 12 : part === 'tarde' ? h >= 12 && h < 20 : h >= 20);
  return candidates.filter((c) => {
    const h = hourOf(c.startTime);
    return h !== null && inPart(h);
  });
}

/** The candidates the message does not tell apart (all of them when it says nothing about which). */
function remaining(text: string, candidates: readonly AmbiguousCandidate[], sports: ReadonlyMap<UUID, Sport>, history: string): AmbiguousCandidate[] {
  const named = candidates.filter((c) => titleWords(c.title).some((w) => new RegExp(`\\b${w}`).test(text)));
  if (named.length > 0 && named.length < candidates.length) return named;
  const bySport = candidates.filter((c) => SPORT_WORDS[sports.get(c.id) ?? 'other'].test(text));
  if (bySport.length > 0 && bySport.length < candidates.length) return bySport;
  const byTime = byTimeOfDay(text, candidates);
  if (byTime && byTime.length > 0 && byTime.length < candidates.length) return byTime;
  const inHistory = candidates.filter((c) => titleWords(c.title).some((w) => history.includes(w)));
  return inHistory.length > 0 && inHistory.length < candidates.length ? inHistory : [...candidates];
}

function planned(context: PlanningContext, date: ISODate, own: boolean): AgendaSession[] {
  const day = context.agenda.find((d) => d.date === date);
  return (day?.sessions ?? []).filter((s) => s.status === 'planned' && (!own || (s.partners.length === 0 && !s.jointSessionId)));
}

function recentText(history: readonly { content: string }[] | undefined): string {
  return plain((history ?? []).slice(-4).map((m) => m.content).join(' '));
}

/** Null when the request is clear: a plural, a named session or a day with fewer than two planned sessions. */
export function findAmbiguity(
  message: string | undefined,
  context: PlanningContext,
  ids: ShortIds,
  history?: readonly { content: string }[],
): Ambiguity | null {
  const text = plain(message ?? '');
  if (!SINGULAR_RE.test(text)) return null;
  const day = resolveDates(message, context.today).find((m) => !m.endDate && m.date >= context.today);
  if (!day) return null;
  const sessions = planned(context, day.date, OWN_RE.test(text));
  if (sessions.length < 2) return null;
  const sports = new Map(sessions.map((s) => [s.id, s.sport] as const));
  const all = sessions.map((s): AmbiguousCandidate => ({ id: s.id, short: ids.toShort.get(s.id) ?? s.id, title: s.title, startTime: s.startTime, option: s.title.slice(0, MAX_OPTION_CHARS).trim() }));
  const left = remaining(text, all, sports, recentText(history));
  return left.length >= 2 ? { date: day.date, relative: relativeDay(day.date, context.today), candidates: left } : null;
}

const COUNT_ES = ['', '', 'dos', 'tres', 'cuatro', 'cinco'];

/** The directive added to the task: the candidates, already computed. */
export function ambiguityDirective(a: Ambiguity): string {
  const list = a.candidates.map((c) => `${c.short} «${c.title}»${c.startTime ? ` (${c.startTime})` : ''}`).join(', ');
  const options = a.candidates.map((c) => `«${c.option}»`).join(', ');
  return `AMBIGUO: ${a.relative} hay ${COUNT_ES[a.candidates.length] ?? a.candidates.length} sesiones: ${list}. No dice a cuál se refiere. Pregunta cuál en reply, pon una option por sesión (${options}) y deja changes vacío.`;
}

/** True when the changes touch more than one of the candidates. */
export function touchesSeveral(changes: readonly PlanChange[], a: Ambiguity): boolean {
  const ids = new Set(a.candidates.map((c) => c.id));
  const touched = new Set(changes.flatMap((c) => (c.op !== 'add' && ids.has(c.workoutId) ? [c.workoutId] : [])));
  return touched.size > 1;
}

/** What the code asks when the model still did not. */
export function ambiguityQuestion(a: Ambiguity): { reply: string; options: string[] } {
  const titles = a.candidates.map((c) => `«${c.title}»`);
  const list = titles.length > 1 ? `${titles.slice(0, -1).join(', ')} y ${titles[titles.length - 1]}` : titles.join('');
  return { reply: `${a.relative.charAt(0).toUpperCase()}${a.relative.slice(1)} tienes ${COUNT_ES[a.candidates.length] ?? a.candidates.length} sesiones: ${list}. ¿A cuál te refieres?`, options: a.candidates.map((c) => c.option) };
}
