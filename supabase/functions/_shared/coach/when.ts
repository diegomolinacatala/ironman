/**
 * Dates the athlete's message mentions, resolved by code (docs/COACH.md §4.4):
 * the model never has to work out what «el jueves» or «ayer» is. Understands
 * hoy, mañana, pasado mañana, ayer, anteayer, weekdays («el jueves» = the next
 * one, or today; with a past verb or «pasado», the previous one; «de la semana
 * que viene»), «este finde», «la semana que viene», «dentro de 3 días»,
 * «el 20», «el 20 de diciembre», «20/12» and ISO dates. «Mañana» as a part of
 * the day («por la mañana») is not a date. Spanish of Spain, accents optional.
 * Pure.
 */
import { addDays, isIsoDate, startOfWeek, weekdayOf } from '../dates.ts';
import type { ISODate } from '../types.ts';

export interface MentionedDate {
  /** The words of the message that name the date. */
  text: string;
  date: ISODate;
  /** Last day when the words name a range («este finde», «la semana que viene»). */
  endDate?: ISODate;
}

interface Hit extends MentionedDate {
  start: number;
  end: number;
}

const WEEKDAY_NAMES = ['lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado', 'domingo'] as const;
const MONTH_NAMES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'] as const;
const WEEKDAY_ALT = WEEKDAY_NAMES.join('|');
const MONTH_ALT = MONTH_NAMES.join('|');

/** Verbs in the past: «el jueves» then means the last one. */
const PAST_VERB_RE = /\b(?:fui|hice|hizo|entren[eé]|corr[ií]|nad[eé]|sal[ií]|mont[eé]|tuve|estuve|me\s+(?:dol[ií]o|encontr[eé]|sent[ií])|hicimos)\b/;

/** Length-preserving fold of Spanish accents, so indexes match the original text. */
function fold(text: string): string {
  return text.toLowerCase().replace(/[áàä]/g, 'a').replace(/[éèë]/g, 'e').replace(/[íìï]/g, 'i').replace(/[óòö]/g, 'o').replace(/[úùü]/g, 'u');
}

function nextWeekday(today: ISODate, weekday: number): ISODate {
  return addDays(today, (weekday - weekdayOf(today) + 7) % 7);
}

function previousWeekday(today: ISODate, weekday: number): ISODate {
  const back = (weekdayOf(today) - weekday + 7) % 7;
  return addDays(today, -(back === 0 ? 7 : back));
}

function daysIn(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

/** The next (or, in the past, the previous) date that has this day of month, in this or a nearby month. */
function dayOfMonth(today: ISODate, day: number, month: number | null, past: boolean): ISODate | null {
  const year = Number(today.slice(0, 4));
  const todayMonth = Number(today.slice(5, 7));
  const candidates: ISODate[] = [];
  for (let offset = -13; offset <= 13; offset += 1) {
    const index = (month ?? todayMonth) - 1 + (month === null ? offset : offset * 12);
    const y = year + Math.floor(index / 12);
    const m = (((index % 12) + 12) % 12) + 1;
    if (day <= daysIn(y, m)) candidates.push(`${y}-${pad(m)}-${pad(day)}`);
  }
  const wanted = past ? candidates.filter((d) => d < today).pop() : candidates.find((d) => d >= today);
  return wanted ?? null;
}

type Matcher = (folded: string, original: string, today: ISODate, past: boolean) => Hit[];

function hit(m: RegExpMatchArray, original: string, date: ISODate, endDate?: ISODate): Hit {
  const start = m.index ?? 0;
  return { start, end: start + m[0].length, text: original.slice(start, start + m[0].length).trim(), date, ...(endDate ? { endDate } : {}) };
}

function matchAll(re: RegExp, folded: string): RegExpMatchArray[] {
  return [...folded.matchAll(re)];
}

const relativeDays: Matcher = (folded, original, today) => {
  const out: Hit[] = [];
  const simple: [RegExp, number][] = [
    [/\bpasado\s+ma[nñ]ana\b/g, 2],
    [/\b(?:anteayer|antes\s+de\s+ayer)\b/g, -2],
    [/\bayer\b/g, -1],
    [/\bhoy\b/g, 0],
  ];
  for (const [re, delta] of simple) out.push(...matchAll(re, folded).map((m) => hit(m, original, addDays(today, delta))));
  // «mañana» is the day, never «la mañana», «esta mañana» or «toda la mañana».
  const tomorrow = matchAll(/\bma[nñ]ana\b/g, folded).filter((m) => !/\b(?:la|esta|toda\s+la)\s+$/.test(folded.slice(0, m.index)));
  out.push(...tomorrow.map((m) => hit(m, original, addDays(today, 1))));
  for (const m of matchAll(/\b(?:dentro\s+de|en)\s+(\d{1,2})\s+d[ií]as\b/g, folded)) out.push(hit(m, original, addDays(today, Number(m[1]))));
  return out;
};

/** «La semana que viene tengo un examen el jueves»: the Thursday of that week (an «y» starts another thing). */
const NEXT_WEEK_BEFORE_RE = /\b(?:semana\s+que\s+viene|proxima\s+semana|semana\s+siguiente|siguiente\s+semana)\b(?!.*\by\b)[^.;!?\n]*$/;

const weekdays: Matcher = (folded, original, today, past) => {
  const re = new RegExp(`\\b(?:(?:el|este|proximo|pasado)\\s+)?(${WEEKDAY_ALT})(\\s+pasado)?(\\s+de\\s+la\\s+(?:semana\\s+que\\s+viene|proxima\\s+semana)|\\s+que\\s+viene|\\s+proximo)?\\b`, 'g');
  return matchAll(re, folded).map((m) => {
    const weekday = WEEKDAY_NAMES.indexOf(m[1] as (typeof WEEKDAY_NAMES)[number]);
    if (m[3] || (!m[2] && NEXT_WEEK_BEFORE_RE.test(folded.slice(0, m.index)))) return hit(m, original, addDays(startOfWeek(today), 7 + weekday));
    const wasLast = Boolean(m[2]) || past;
    return hit(m, original, wasLast ? previousWeekday(today, weekday) : nextWeekday(today, weekday));
  });
};

const ranges: Matcher = (folded, original, today) => {
  const out: Hit[] = [];
  const monday = startOfWeek(today);
  for (const m of matchAll(/\b(?:la\s+)?(?:semana\s+que\s+viene|proxima\s+semana|semana\s+siguiente|siguiente\s+semana)\b/g, folded)) {
    out.push(hit(m, original, addDays(monday, 7), addDays(monday, 13)));
  }
  for (const m of matchAll(/\b(?:este|el)\s+(?:finde|fin\s+de\s+semana)\b/g, folded)) {
    const saturday = weekdayOf(today) >= 5 ? today : addDays(monday, 5);
    out.push(hit(m, original, saturday, addDays(monday, 6)));
  }
  return out;
};

/** «20/12», «20-12-2026», «2026-12-20». */
const numericDates: Matcher = (folded, original, today, past) => {
  const out: Hit[] = [];
  for (const m of matchAll(/\b\d{4}-\d{2}-\d{2}\b/g, folded)) if (isIsoDate(m[0])) out.push(hit(m, original, m[0]));
  // «20/12» or «20-12-2026»; never «2-3 series» or «3.5 h».
  for (const m of matchAll(/\b(\d{1,2})(?:\/(\d{1,2})(?:\/\d{2,4})?|-(\d{1,2})-\d{2,4})\b/g, folded)) {
    const month = Number(m[2] ?? m[3]);
    const date = month >= 1 && month <= 12 ? dayOfMonth(today, Number(m[1]), month, past) : null;
    if (date) out.push(hit(m, original, date));
  }
  return out;
};

/** «el 20 de diciembre», «el 20» (not «el 20 %», «el 20' de calentamiento»). */
const calendarDays: Matcher = (folded, original, today, past) => {
  const out: Hit[] = [];
  const withMonth = new RegExp(`\\b(?:el\\s+)?(\\d{1,2})\\s+de\\s+(${MONTH_ALT})\\b`, 'g');
  for (const m of matchAll(withMonth, folded)) {
    const date = dayOfMonth(today, Number(m[1]), MONTH_NAMES.indexOf(m[2] as (typeof MONTH_NAMES)[number]) + 1, past);
    if (date) out.push(hit(m, original, date));
  }
  const bare = /\bel\s+(\d{1,2})\b(?!\s*(?:%|'|"|min|minutos|km|k\b|w\b|h\b|horas?|ppm|kg|m\b|series|x))/g;
  for (const m of matchAll(bare, folded)) {
    const day = Number(m[1]);
    const date = day >= 1 && day <= 31 ? dayOfMonth(today, day, null, past) : null;
    if (date) out.push(hit(m, original, date));
  }
  return out;
};

const MATCHERS: readonly Matcher[] = [relativeDays, weekdays, ranges, numericDates, calendarDays];

/** Longest first, then drop whatever overlaps a kept hit («pasado mañana» over «mañana»). */
function withoutOverlaps(hits: readonly Hit[]): Hit[] {
  const sorted = [...hits].sort((a, b) => b.end - b.start - (a.end - a.start) || a.start - b.start);
  const kept: Hit[] = [];
  for (const h of sorted) if (!kept.some((k) => h.start < k.end && k.start < h.end)) kept.push(h);
  return kept.sort((a, b) => a.start - b.start);
}

/** The dates the message names, in order of appearance, resolved against `today`. */
export function resolveDates(message: string | undefined, today: ISODate): MentionedDate[] {
  if (!message) return [];
  const folded = fold(message);
  const past = PAST_VERB_RE.test(folded);
  const hits = MATCHERS.flatMap((match) => match(folded, message, today, past));
  return withoutOverlaps(hits).map(({ start: _s, end: _e, ...mentioned }) => mentioned);
}
