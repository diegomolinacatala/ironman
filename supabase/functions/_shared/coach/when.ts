/**
 * Dates the athlete's message mentions, resolved by code (docs/COACH.md §4.4):
 * the model never has to work out what «el jueves» or «ayer» is. Understands
 * hoy, mañana, pasado mañana, ayer, anteayer, weekdays («el jueves» = the next
 * one, or today; with a past verb in its own clause, or «pasado», the previous
 * one; «de esta semana»; «de la semana que viene»; «el jueves 24»), «este
 * finde», «el finde que viene», «la semana que viene», «dentro de 3 días»,
 * «en dos semanas», «el 20», «el día 20», «el 20 de diciembre» (also «dic»),
 * «20/12», «20/12/2027» and ISO dates. «Mañana» as a part of the day («por la
 * mañana») is not a date. Whether a day is past or future is decided per
 * clause; when a clause has both readings, or «próximo / que viene» can mean
 * this week or the next, the date is left out rather than guessed. Spanish of
 * Spain, accents optional. Pure.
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
const MONTH_NUMBERS: Record<string, number> = {
  enero: 1, ene: 1, febrero: 2, feb: 2, marzo: 3, mar: 3, abril: 4, abr: 4, mayo: 5, may: 5, junio: 6, jun: 6,
  julio: 7, jul: 7, agosto: 8, ago: 8, septiembre: 9, sept: 9, sep: 9, octubre: 10, oct: 10, noviembre: 11, nov: 11, diciembre: 12, dic: 12,
};
const WEEKDAY_ALT = WEEKDAY_NAMES.join('|');
const MONTH_ALT = Object.keys(MONTH_NUMBERS).join('|');
const NUMBER_WORDS: Record<string, number> = { un: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12, quince: 15, veinte: 20 };
const COUNT_ALT = `\\d{1,2}|${Object.keys(NUMBER_WORDS).join('|')}`;
/** A number followed by one of these is a quantity, not a day. */
const UNIT_ALT = "%|'|\"|min|minutos|km|k\\b|w\\b|h\\b|horas?|ppm|kg|m\\b|series|x|veces|rondas|vueltas|repeticiones|sesiones|entrenos";

/** Verbs in the past: «el jueves» then means the last one. */
const PAST_VERB_RE = /\b(?:fui|hice|hizo|entren[eé]|corr[ií]|nad[eé]|sal[ií]|mont[eé]|tuve|estuve|me\s+(?:dol[ií]o|encontr[eé]|sent[ií])|hicimos)\b/;

/** Verbs of plans and requests: the day next to them is still to come. */
const PLAN_VERB_RE = /\b(?:mueve|mover|muevo|pasa|pasame|pasar|pasalo|cambia|cambiame|cambiar|cambio|quiero|queremos|quisiera|prefiero|tengo|tenemos|tendre|puedo|podre|podemos|voy|vamos|vas|toca|hay|habra|estare|estaremos|hare|haremos|haz|pon|ponme|quita|quitame|borra|anula|cancela|descanso|descansar|libre|ocupado|apunta|planifica|replanifica|pospon|adelanta|retrasa|sustituye|sustituir|juego|jugare|saldre|entrenare)\b/;

/** Length-preserving fold of Spanish accents, so indexes match the original text. */
function fold(text: string): string {
  return text.toLowerCase().replace(/[áàä]/g, 'a').replace(/[éèë]/g, 'e').replace(/[íìï]/g, 'i').replace(/[óòö]/g, 'o').replace(/[úùü]/g, 'u');
}

/** `true` past, `false` future, `null` both readings fit (the date is left out). */
type Tense = boolean | null;
type TenseAt = (index: number) => Tense;

interface Clause {
  start: number;
  tense: Tense;
  bare: boolean;
  joinedBefore: boolean;
  joinedAfter: boolean;
}

const CLAUSE_BREAK_RE = /[,.;!?\n]|\s(?:y|e|pero|aunque|mientras|luego|despues)\s/g;
const BARE_WORDS_RE = new RegExp(`\\b(?:${WEEKDAY_ALT}|${MONTH_ALT}|el|la|los|las|del|de|este|esta|pasado|proximo|ultimo|que|viene|y|e|\\d+)\\b|[/\\s-]`, 'g');

function clauseOf(text: string, start: number, joinedBefore: boolean, joinedAfter: boolean): Clause {
  const past = PAST_VERB_RE.test(text);
  const plan = PLAN_VERB_RE.test(text);
  const bare = !past && !plan && text.replace(BARE_WORDS_RE, '').trim() === '';
  return { start, tense: past && plan ? null : past, bare, joinedBefore, joinedAfter };
}

/** Splits the message in clauses and lets a list of bare dates («el lunes y el martes salí») share the verb. */
function tenseOf(folded: string): TenseAt {
  const clauses: Clause[] = [];
  let from = 0;
  let joinedBefore = false;
  const push = (end: number, joinedAfter: boolean): void => {
    clauses.push(clauseOf(folded.slice(from, end), from, joinedBefore, joinedAfter));
  };
  for (const m of folded.matchAll(CLAUSE_BREAK_RE)) {
    const joins = /^\s(?:y|e)\s$/.test(m[0]);
    push(m.index ?? 0, joins);
    from = (m.index ?? 0) + m[0].length;
    joinedBefore = joins;
  }
  push(folded.length, false);
  for (let i = clauses.length - 2; i >= 0; i -= 1) {
    if (clauses[i].bare && clauses[i].joinedAfter) clauses[i].tense = clauses[i + 1].tense;
  }
  for (let i = 1; i < clauses.length; i += 1) {
    if (clauses[i].bare && clauses[i].joinedBefore && !clauses[i].joinedAfter) clauses[i].tense = clauses[i - 1].tense;
  }
  return (index) => {
    const clause = [...clauses].reverse().find((c) => c.start <= index);
    return clause ? clause.tense : false;
  };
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

/** The next (or, in the past, the previous) date that has this day of month (and weekday, if given), in this or a nearby month. */
function dayOfMonth(today: ISODate, day: number, month: number | null, past: boolean, weekday: number | null = null): ISODate | null {
  const year = Number(today.slice(0, 4));
  const todayMonth = Number(today.slice(5, 7));
  const candidates: ISODate[] = [];
  for (let offset = -13; offset <= 13; offset += 1) {
    const index = (month ?? todayMonth) - 1 + (month === null ? offset : offset * 12);
    const y = year + Math.floor(index / 12);
    const m = (((index % 12) + 12) % 12) + 1;
    const date = `${y}-${pad(m)}-${pad(day)}`;
    if (day <= daysIn(y, m) && (weekday === null || weekdayOf(date) === weekday)) candidates.push(date);
  }
  const wanted = past ? candidates.filter((d) => d < today).pop() : candidates.find((d) => d >= today);
  return wanted ?? null;
}

type Matcher = (folded: string, original: string, today: ISODate, tenseAt: TenseAt) => Hit[];

function hitSpan(start: number, end: number, original: string, date: ISODate, endDate?: ISODate): Hit {
  return { start, end, text: original.slice(start, end).trim(), date, ...(endDate ? { endDate } : {}) };
}

function hit(m: RegExpMatchArray, original: string, date: ISODate, endDate?: ISODate): Hit {
  const start = m.index ?? 0;
  return hitSpan(start, start + m[0].length, original, date, endDate);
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
  // «de hoy en ocho» is a week from today, «de hoy en quince» two weeks.
  for (const m of matchAll(/\bde\s+hoy\s+en\s+(ocho|quince)(?:\s+d[ií]as)?\b/g, folded)) out.push(hit(m, original, addDays(today, m[1] === 'ocho' ? 7 : 14)));
  const counted = new RegExp(`\\b(?:dentro\\s+de|en)\\s+(${COUNT_ALT})\\s+(d[ií]as?|semanas?)\\b`, 'g');
  for (const m of matchAll(counted, folded)) {
    const n = NUMBER_WORDS[m[1]] ?? Number(m[1]);
    const weeks = m[2].startsWith('s');
    out.push(hit(m, original, addDays(today, weeks ? n * 7 : n === 15 ? 14 : n)));
  }
  return out;
};

/** «La semana que viene tengo un examen el jueves»: the Thursday of that week (an «y» starts another thing). */
const NEXT_WEEK_BEFORE_RE = /\b(?:semana\s+que\s+viene|proxima\s+semana|semana\s+siguiente|siguiente\s+semana)\b(?!.*\by\b)[^.;!?\n]*$/;

/** What may follow a weekday: «pasado», «que viene», «de esta semana», «de la semana que viene». */
const WEEKDAY_SUFFIX_RE = /^(?:\s+(pasado|ultimo)\b|\s+(que\s+viene|proximo)\b|\s+de\s+(?:la\s+)?(semana\s+que\s+viene|proxima\s+semana|siguiente\s+semana)\b|\s+de\s+(esta\s+semana)\b)/;
const DAY_NUMBER_RE = new RegExp(`^\\s+(\\d{1,2})\\b(?!\\s*(?:${UNIT_ALT}))`);
const MONTH_AFTER_NUMBER_RE = new RegExp(`^\\s+\\d{1,2}\\s+de\\s+(?:${MONTH_ALT})\\b`);

interface WeekdayReading {
  explicitPast: boolean;
  nextReference: boolean;
  nextWeek: boolean;
  thisWeek: boolean;
  dayNumber: number | null;
  length: number;
}

function readWeekday(m: RegExpMatchArray, tail: string, before: string): WeekdayReading {
  const suffix = WEEKDAY_SUFFIX_RE.exec(tail);
  const dayNumber = suffix ? null : DAY_NUMBER_RE.exec(tail);
  const explicitPast = m[1] === 'pasado' || m[1] === 'ultimo' || Boolean(suffix?.[1]);
  const nextWeek = Boolean(suffix?.[3]) || (!explicitPast && !suffix && NEXT_WEEK_BEFORE_RE.test(before));
  return {
    explicitPast,
    nextReference: m[1] === 'proximo' || Boolean(suffix?.[2]),
    nextWeek,
    thisWeek: Boolean(suffix?.[4]),
    dayNumber: dayNumber ? Number(dayNumber[1]) : null,
    length: (suffix ?? dayNumber)?.[0].length ?? 0,
  };
}

function weekdayDate(today: ISODate, weekday: number, r: WeekdayReading, tense: Tense): ISODate | null {
  if (r.explicitPast) return previousWeekday(today, weekday);
  if (r.thisWeek) return addDays(startOfWeek(today), weekday);
  if (r.nextWeek) return addDays(startOfWeek(today), 7 + weekday);
  // «el jueves que viene» said on a Tuesday is this Thursday or the next: two readings.
  if (r.nextReference) return weekday > weekdayOf(today) ? null : addDays(startOfWeek(today), 7 + weekday);
  if (r.dayNumber !== null) return tense === null ? null : dayOfMonth(today, r.dayNumber, null, tense, weekday);
  if (tense === null) return null;
  return tense ? previousWeekday(today, weekday) : nextWeekday(today, weekday);
}

const weekdays: Matcher = (folded, original, today, tenseAt) => {
  const re = new RegExp(`\\b(?:(?:el|este)\\s+)?(?:(proximo|pasado|ultimo)\\s+)?(${WEEKDAY_ALT})\\b`, 'g');
  const out: Hit[] = [];
  for (const m of matchAll(re, folded)) {
    const start = m.index ?? 0;
    const tail = folded.slice(start + m[0].length);
    // «el lunes 21 de diciembre»: the calendar date names the day, not the weekday.
    if (MONTH_AFTER_NUMBER_RE.test(tail)) continue;
    const reading = readWeekday(m, tail, folded.slice(0, start));
    const date = weekdayDate(today, WEEKDAY_NAMES.indexOf(m[2] as (typeof WEEKDAY_NAMES)[number]), reading, tenseAt(start));
    if (date) out.push(hitSpan(start, start + m[0].length + reading.length, original, date));
  }
  return out;
};

const ranges: Matcher = (folded, original, today) => {
  const out: Hit[] = [];
  const monday = startOfWeek(today);
  for (const m of matchAll(/\b(?:la\s+)?(?:semana\s+que\s+viene|proxima\s+semana|semana\s+siguiente|siguiente\s+semana)\b/g, folded)) {
    out.push(hit(m, original, addDays(monday, 7), addDays(monday, 13)));
  }
  const weekend = /\b(?:(?:este|el)\s+(?:(proximo|siguiente)\s+)?|(proximo|siguiente)\s+)(?:finde|fin\s+de\s+semana)(\s+que\s+viene|\s+proximo|\s+siguiente)?\b/g;
  for (const m of matchAll(weekend, folded)) {
    const next = Boolean(m[1] || m[2] || m[3]);
    const saturday = next ? addDays(monday, 12) : weekdayOf(today) >= 5 ? today : addDays(monday, 5);
    out.push(hit(m, original, saturday, next ? addDays(monday, 13) : addDays(monday, 6)));
  }
  return out;
};

/** «20/12», «20/12/2027», «20-12-2026», «2026-12-20»; never «3/4 de la sesión». */
const NOT_A_DATE_TAIL_RE = new RegExp(`^\\s*(?:de\\s+(?:la|el|los|las|lo)\\b|del\\b|(?:${UNIT_ALT}))`);

const numericDates: Matcher = (folded, original, today, tenseAt) => {
  const out: Hit[] = [];
  for (const m of matchAll(/\b\d{4}-\d{2}-\d{2}\b/g, folded)) if (isIsoDate(m[0])) out.push(hit(m, original, m[0]));
  // Never «2-3 series» or «3.5 h».
  for (const m of matchAll(/\b(\d{1,2})(?:\/(\d{1,2})(?:\/(\d{2,4}))?|-(\d{1,2})-(\d{2,4}))\b/g, folded)) {
    const day = Number(m[1]);
    const month = Number(m[2] ?? m[4]);
    const yearText = m[3] ?? m[5];
    if (month < 1 || month > 12) continue;
    if (yearText) {
      const iso = `${yearText.length === 2 ? 2000 + Number(yearText) : Number(yearText)}-${pad(month)}-${pad(day)}`;
      if (isIsoDate(iso)) out.push(hit(m, original, iso));
      continue;
    }
    const tense = tenseAt(m.index ?? 0);
    if (NOT_A_DATE_TAIL_RE.test(folded.slice((m.index ?? 0) + m[0].length)) || tense === null) continue;
    const date = dayOfMonth(today, day, month, tense);
    if (date) out.push(hit(m, original, date));
  }
  return out;
};

/** «el 20 de diciembre», «el 24 de dic», «el 20», «el día 20» (not «el 20 %», «el 20' de calentamiento»). */
const calendarDays: Matcher = (folded, original, today, tenseAt) => {
  const out: Hit[] = [];
  const withMonth = new RegExp(`\\b(?:el\\s+)?(\\d{1,2})\\s+de\\s+(${MONTH_ALT})\\b(?:\\s+de(?:l)?\\s+(\\d{4})\\b)?`, 'g');
  for (const m of matchAll(withMonth, folded)) {
    const month = MONTH_NUMBERS[m[2]];
    const tense = tenseAt(m.index ?? 0);
    if (m[3]) {
      const iso = `${m[3]}-${pad(month)}-${pad(Number(m[1]))}`;
      if (isIsoDate(iso)) out.push(hit(m, original, iso));
    } else if (tense !== null) {
      const date = dayOfMonth(today, Number(m[1]), month, tense);
      if (date) out.push(hit(m, original, date));
    }
  }
  const bare = new RegExp(`\\b(?:el\\s+(?:d[ií]a\\s+)?|d[ií]a\\s+)(\\d{1,2})\\b(?!\\s*(?:${UNIT_ALT}|de\\s+(?:la|el|los|las)\\b))`, 'g');
  for (const m of matchAll(bare, folded)) {
    const day = Number(m[1]);
    const tense = tenseAt(m.index ?? 0);
    const date = day >= 1 && day <= 31 && tense !== null ? dayOfMonth(today, day, null, tense) : null;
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
  const tenseAt = tenseOf(folded);
  const hits = MATCHERS.flatMap((match) => match(folded, message, today, tenseAt));
  return withoutOverlaps(hits).map(({ start: _s, end: _e, ...mentioned }) => mentioned);
}
