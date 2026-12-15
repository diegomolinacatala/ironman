/**
 * What the athlete must never read (docs/COACH.md §4.7): short ids (w5) and talk
 * about the model's own correction («tienes razón, me he liado»). The athlete
 * does not see the first answer, so there is nothing to correct. Found → one
 * repair; still there → code rewrites: the id becomes «Título» and its day, the
 * apologetic sentences go. Pure.
 */
import { addDays, weekdayOf, WEEKDAYS_ES } from '../dates.ts';
import { relativeDay } from '../planning/agenda.ts';
import type { ISODate, PlanChange, Workout } from '../types.ts';
import { deDay } from './narrate.ts';
import type { ShortIds } from './short-ids.ts';

const ID_RE = /\bw\d{1,2}\b/gi;
const CORRECTION_RE =
  /\b(?:tienes\s+raz[oó]n|me\s+he\s+liado|me\s+(?:he\s+)?equivoc\w*|perd[oó]n\w*|disculp\w*|lo\s+siento|mi\s+error|error\s+m[ií]o|corrijo|rectifico|correcci[oó]n|como\s+te\s+dec[ií]a|mi\s+respuesta\s+anterior|antes\s+me\s+(?:he\s+)?(?:confundido|liado))\b/i;

interface Texts {
  reply: string;
  summary: string;
  options: readonly string[];
  reasons: readonly string[];
}

/** What is wrong in the athlete-facing texts, as sentences for the repair message. */
export function leakProblems(texts: Texts): string[] {
  const all = [texts.reply, texts.summary, ...texts.options, ...texts.reasons];
  const ids = [...new Set(all.flatMap((t) => t.match(ID_RE) ?? []))];
  const out: string[] = [];
  if (ids.length > 0) out.push(`Has escrito ids de sesión (${ids.join(', ')}) en un texto que lee el atleta: él no ve ids. Nombra la sesión por su título y su día.`);
  if (all.some((t) => CORRECTION_RE.test(t))) out.push('Hablas de una corrección o pides perdón: el atleta NO ha visto tu respuesta anterior. Contesta como si fuera la primera, sin disculpas ni menciones.');
  return out;
}

/** «w5» → «Rodaje» del jueves (or «esa sesión» when the id is unknown). */
export function replaceIds(text: string, ids: ShortIds, workouts: readonly Workout[], today: ISODate): string {
  return text.replace(ID_RE, (short) => {
    const id = ids.toUuid.get(short.toLowerCase());
    const w = id ? workouts.find((x) => x.id === id) : undefined;
    return w ? `«${w.title}» ${deDay(relativeDay(w.date, today))}` : 'esa sesión';
  });
}

/** The text without the sentences that talk about a correction. */
export function dropCorrections(text: string): string {
  return text
    .split(/(?<=[.!?…])\s+/)
    .filter((s) => !CORRECTION_RE.test(s))
    .join(' ')
    .trim();
}

const RELATIVE_DAYS: readonly { word: string; offset: number }[] = [
  { word: 'pasado mañana', offset: 2 },
  { word: 'mañana', offset: 1 },
  { word: 'hoy', offset: 0 },
];
const plainWord = (text: string): string => text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const WEEKDAY_NAMES = WEEKDAYS_ES.map((d) => plainWord(d));
const RELATIVE_WEEKDAY_RE = new RegExp(`\\b(?:(del?|para|el)\\s+)?(pasado ma[nñ]ana|ma[nñ]ana|hoy)\\s+(?:(?:el|del)\\s+)?(${WEEKDAYS_ES.join('|')})\\b`, 'gi');

/**
 * «mañana sábado» when tomorrow is Wednesday: the relative word and the weekday
 * disagree, and the weekday is the safer of the two. «el fondo de mañana sábado»
 * → «el fondo del sábado». They agree → untouched.
 */
export function fixRelativeDays(text: string, today: ISODate): string {
  return text.replace(RELATIVE_WEEKDAY_RE, (match, prep: string | undefined, relative: string, weekday: string) => {
    const offset = RELATIVE_DAYS.find((r) => plainWord(relative) === plainWord(r.word))?.offset ?? 0;
    const name = plainWord(weekday);
    if (weekdayOf(addDays(today, offset)) === WEEKDAY_NAMES.indexOf(name)) return match;
    const day = WEEKDAYS_ES[WEEKDAY_NAMES.indexOf(name)].toLowerCase();
    const p = (prep ?? '').toLowerCase();
    const fixed = p === 'de' || p === 'del' ? `del ${day}` : p === 'para' ? `para el ${day}` : `el ${day}`;
    return /^[A-ZÁÉÍÓÚÑ]/.test(match) ? fixed.charAt(0).toUpperCase() + fixed.slice(1) : fixed;
  });
}

export function scrubText(text: string, ids: ShortIds, workouts: readonly Workout[], today: ISODate): string {
  return fixRelativeDays(replaceIds(dropCorrections(text), ids, workouts, today), today);
}

export function scrubChanges(changes: readonly PlanChange[], ids: ShortIds, workouts: readonly Workout[], today: ISODate): PlanChange[] {
  return changes.map((c) => ({ ...c, reason: replaceIds(c.reason, ids, workouts, today) }));
}
