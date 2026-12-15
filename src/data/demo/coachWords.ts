/**
 * Words of the rules coach (no AI): day references inside the editable window
 * (hoy, mañana, pasado mañana, lunes…domingo), date ranges ("del jueves al
 * domingo"), times of day, sports and the session the words point to. Shared
 * by the plan edits (`coachEdits`) and the situations (`coachSituations`).
 * Spanish (Spain), accents optional. Pure.
 */
import { addDays, diffDays, formatDayMedium, startOfWeek, weekdayOf } from '@/domain/dates';
import type { Readiness } from '@/domain/readiness';
import type { ReplanInput } from '@/domain/replanner';
import type { ISODate, ISOTime, LifeEventDraft, PlanChange, Sport, Workout } from '@/domain/types';

export interface EditResult {
  changes: PlanChange[];
  summary: string;
  /** Imprevisto the athlete told in the message (exams, travel…): logged before the proposal is stored. */
  logEvent?: LifeEventDraft;
}

export interface EditContext {
  today: ISODate;
  /** Workouts of today..today+6 at least (planned and done). */
  workouts: readonly Workout[];
  /** Base re-planner input (profile, busy blocks, events, quedadas, races, week plan). */
  replanInput: ReplanInput;
  /** Today's readiness (watch + check-in), when known: "estoy cansado" eases today's plan from it. */
  readiness?: Readiness | null;
}

/** Editable window (same as the re-planner): today..today+6. */
export const WINDOW_DAYS = 7;

const WEEKDAYS = ['lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado', 'domingo'];

/** Lowercase without accents ("miércoles" → "miercoles"), so the patterns stay simple. */
export function plain(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');
}

export function capitalized(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

// ---------------------------------------------------------------------------
// Days
// ---------------------------------------------------------------------------

export interface DayRef {
  /** The word as written, without accents ("sabado", "manana"…). */
  word: string;
  date: ISODate;
  /** Index in the (plain) message. */
  index: number;
  /** Preceded by "al", "a", "para" (a destination). */
  destination: boolean;
  /** Preceded by "del", "de" (where the session is now). */
  source: boolean;
}

const DAY_WORDS = 'pasado manana|hoy|manana|lunes|martes|miercoles|jueves|viernes|sabado|domingo';
const DAY_RE = new RegExp(`\\b(${DAY_WORDS})\\b`, 'g');

/** The date a day word means, looking from `from` (default today) up to a week ahead. */
export function dateOfWord(word: string, today: ISODate, from: ISODate = today): ISODate | null {
  if (word === 'hoy') return today;
  if (word === 'manana') return addDays(today, 1);
  if (word === 'pasado manana') return addDays(today, 2);
  const weekday = WEEKDAYS.indexOf(word);
  if (weekday < 0) return null;
  for (let i = 0; i < WINDOW_DAYS; i += 1) {
    const d = addDays(from, i);
    if (weekdayOf(d) === weekday) return d;
  }
  return null;
}

/** "lunes"…"domingo" (not hoy / mañana / pasado mañana). */
export function isWeekdayWord(word: string): boolean {
  return WEEKDAYS.includes(word);
}

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
/** "sábado 7", "viernes 6 de noviembre": a number right after a weekday (not a clock time or a distance). */
const DAY_NUMBER_RE = new RegExp(`^\\s+(\\d{1,2})(?:\\s+de\\s+(${MONTHS.join('|')}))?(?=$|[\\s,.;?!])(?!\\s*(?:h\\b|min|km|k\\b|m\\b|x\\b|series|vueltas|:))`);
const NEXT_WEEKDAY_RE = /^\s+(?:que viene|proximo|proxima)\b/;

export interface DayScan {
  refs: DayRef[];
  /** Weekdays given with a number that is not that day inside the window ("sábado 7" a month away): not placeable. */
  unplaced: number;
}

/** True when `date` is the `day` (and `month` when given) the athlete wrote. */
function matchesNumber(date: ISODate, day: number, month: string | undefined): boolean {
  if (Number(date.slice(8, 10)) !== day) return false;
  return month === undefined || MONTHS.indexOf(month) === Number(date.slice(5, 7)) - 1;
}

/** Day references in order ("por la mañana" / "esta mañana" are times of day, not tomorrow). */
export function scanDays(message: string, today: ISODate): DayScan {
  const text = plain(message);
  const refs: DayRef[] = [];
  let unplaced = 0;
  for (const match of text.matchAll(DAY_RE)) {
    const word = match[1] ?? '';
    const index = match.index ?? 0;
    const before = text.slice(Math.max(0, index - 10), index);
    if (word === 'manana' && /(?:la|esta)\s+$/.test(before)) continue;
    const after = text.slice(index + word.length);
    const weekday = isWeekdayWord(word);
    // "el pasado jueves" / "el jueves pasado" is a day gone by: the window cannot place it.
    if (weekday && (/\bpasad[oa]\s+$/.test(before) || /^\s+pasad[oa]\b/.test(after))) {
      unplaced += 1;
      continue;
    }
    let date = dateOfWord(word, today);
    if (date && weekday) {
      const num = DAY_NUMBER_RE.exec(after);
      if (num && !matchesNumber(date, Number(num[1]), num[2])) {
        unplaced += 1;
        continue;
      }
      // The weekday we are on, "que viene": next week's, outside the window.
      if (date === today && NEXT_WEEKDAY_RE.test(after)) date = addDays(today, WINDOW_DAYS);
    }
    if (date) refs.push({ word, date, index, destination: /(?:\bal|\ba|\bpara(?: el)?|\bhasta el)\s+$/.test(before), source: /\bdel?\s+$/.test(before) });
  }
  return { refs, unplaced };
}

export function dayRefs(message: string, today: ISODate): DayRef[] {
  return scanDays(message, today).refs;
}

/** A weekday the message gives with a number or "pasado" that the window cannot place. */
export function hasUnplacedDay(message: string, today: ISODate): boolean {
  return scanDays(message, today).unplaced > 0;
}

export function dayLabel(date: ISODate, today: ISODate): string {
  if (date === today) return 'hoy';
  if (date === addDays(today, 1)) return 'mañana';
  return `el ${formatDayMedium(date)}`;
}

/** «del jue 17 dic», «de hoy». */
export function fromDay(date: ISODate, today: ISODate): string {
  return `de ${dayLabel(date, today)}`.replace(/^de el /, 'del ');
}

/** «al vie 18 dic», «a mañana». */
export function toDay(date: ISODate, today: ISODate): string {
  return `a ${dayLabel(date, today)}`.replace(/^a el /, 'al ');
}

export interface DateRange {
  from: ISODate;
  to: ISODate;
}

const RANGE_RE = new RegExp(`\\b(?:del|de|desde el|desde)\\s+(${DAY_WORDS})\\s+(?:al|a|hasta el|hasta)\\s+(${DAY_WORDS})\\b`);
const UNTIL_RE = new RegExp(`\\bhasta (?:el )?(${DAY_WORDS})\\b`);
const THIS_WEEK_RE = /\b(?:esta semana|toda la semana|estos dias|los proximos dias|estas semanas)\b/;
const NEXT_WEEK_RE = /\b(?:la semana que viene|la proxima semana|la semana siguiente)\b/;

/**
 * The days a situation covers: "del jueves al domingo", "hasta el viernes",
 * "esta semana" (to Sunday, or the next 7 days on a weekend), "la semana que
 * viene", or a single day; null when the message names none.
 */
export function rangeIn(message: string, today: ISODate): DateRange | null {
  const text = plain(message);
  const span = RANGE_RE.exec(text);
  if (span?.[1] && span[2]) {
    const from = dateOfWord(span[1], today);
    const to = from ? dateOfWord(span[2], today, from) : null;
    if (from && to) return { from, to };
  }
  const until = UNTIL_RE.exec(text);
  if (until?.[1]) {
    const to = dateOfWord(until[1], today);
    if (to) return { from: today, to };
  }
  if (NEXT_WEEK_RE.test(text)) {
    const monday = addDays(startOfWeek(today), 7);
    return { from: monday, to: addDays(monday, 6) };
  }
  if (THIS_WEEK_RE.test(text)) {
    const sunday = addDays(startOfWeek(today), 6);
    // On Saturday or Sunday "esta semana" means the days ahead.
    return { from: today, to: sunday > addDays(today, 1) ? sunday : addDays(today, WINDOW_DAYS - 1) };
  }
  const days = listedDays(message, today);
  const first = days[0];
  const last = days[days.length - 1];
  return first && last ? { from: first, to: last } : null;
}

/** Words between two day words that still make one list: "hoy y mañana", "ni hoy ni mañana", "el jueves, el viernes y el sábado". */
const LIST_GAP_RE = /^[\s,]*(?:y|e|ni|o)?\s*(?:el|la)?\s*$/;

/**
 * The days a message lists: "el jueves y el viernes", "ni hoy ni mañana" → both; one day → that day.
 * A day after unrelated words ("mañana no puedo, el sábado tampoco") starts another list and is left out.
 */
export function listedDays(message: string, today: ISODate): ISODate[] {
  const text = plain(message);
  const { refs } = scanDays(message, today);
  const first = refs[0];
  if (!first) return [];
  const dates = [first.date];
  let end = first.index + first.word.length;
  for (const ref of refs.slice(1)) {
    if (!LIST_GAP_RE.test(text.slice(end, ref.index)) || ref.source || ref.destination) break;
    dates.push(ref.date);
    end = ref.index + ref.word.length;
  }
  return [...new Set(dates)].sort();
}

/** True when the days are not one after another ("el lunes y el jueves"): not a span. */
export function isGapped(dates: readonly ISODate[]): boolean {
  return dates.some((d, i) => i > 0 && diffDays(d, dates[i - 1]!) > 1);
}

/** Every day the message covers: a range expanded ("del jueves al sábado", "hasta el viernes", "esta semana"), else the listed days. */
export function namedDays(message: string, today: ISODate): ISODate[] {
  const text = plain(message);
  const explicit = RANGE_RE.test(text) || UNTIL_RE.test(text) || NEXT_WEEK_RE.test(text) || THIS_WEEK_RE.test(text);
  const range = explicit ? rangeIn(message, today) : null;
  if (!range) return listedDays(message, today);
  const days: ISODate[] = [];
  for (let d = range.from; d <= range.to && days.length < 14; d = addDays(d, 1)) days.push(d);
  return days;
}

/** "el lunes y el jueves" style list that is not a span, or any day the window cannot place: not one reading. */
export function hasGappedDays(message: string, today: ISODate): boolean {
  return isGapped(listedDays(message, today));
}

// ---------------------------------------------------------------------------
// Times of day
// ---------------------------------------------------------------------------

const TIME_RE = /\ba las (\d{1,2})(?:[:.](\d{2}))?/;

/** The part of the day written right after the hour: "a las 8 de la mañana", "a las 9 por la noche". */
const HOUR_MARKER_RE = /^(?:[:.]\d{2})?\s*(?:h|horas)?\s*(?:de|por|en)\s+la\s+(manana|madrugada|tarde|noche)\b/;

/**
 * "a las 7:30" → "07:30". An hour from 1 to 11 is p.m. with "de la tarde / noche" next to it, or
 * anywhere in the message when `evening` says the plan is an evening one (a dinner); "de la mañana"
 * next to it always wins. "las 12 de la noche" is 23:59 of the same day (every time here belongs to one day).
 */
export function timeIn(text: string, opts: { evening?: boolean } = {}): ISOTime | null {
  const m = TIME_RE.exec(text);
  if (!m) return null;
  let hour = Number(m[1]);
  const marker = HOUR_MARKER_RE.exec(text.slice(m.index + m[0].length))?.[1];
  if (marker === 'noche' && hour === 12) return '23:59';
  if (hour >= 1 && hour < 12) {
    const pm = marker ? marker === 'tarde' || marker === 'noche' : opts.evening === true || /tarde|noche/.test(text);
    if (pm) hour += 12;
  }
  if (hour > 23) return null;
  return `${String(hour).padStart(2, '0')}:${m[2] ?? '00'}`;
}

const TIME_OF_DAY: readonly [RegExp, ISOTime][] = [
  [/\bpor la manana\b|\ba primera hora\b|\btemprano\b|\bantes de (?:ir a )?(?:trabajar|clase)\b/, '07:30'],
  [/\b(?:a|al) mediodia\b|\ba la hora de comer\b/, '14:00'],
  [/\bpor la tarde\b|\bdespues de (?:trabajar|clase)\b|\bal salir de (?:trabajar|clase)\b/, '18:30'],
  [/\bpor la noche\b/, '20:30'],
];

/** "a las 7", "por la mañana", "a mediodía", "por la tarde", "por la noche" → a start time; null without one. */
export function timeOfDay(text: string): ISOTime | null {
  const p = plain(text);
  return timeIn(p) ?? TIME_OF_DAY.find(([re]) => re.test(p))?.[1] ?? null;
}

export type DayPart = 'morning' | 'afternoon' | 'night';

const DAY_PARTS: readonly [DayPart, RegExp][] = [
  ['morning', /\bpor la manana\b|\besta manana\b|\ba primera hora\b|\btemprano\b/],
  ['afternoon', /\bpor la tarde\b|\besta tarde\b/],
  ['night', /\bpor la noche\b|\besta noche\b/],
];

/** The part of the day the message names, or null when it names none or several. */
export function partOfDayIn(text: string): DayPart | null {
  const p = plain(text);
  const found = DAY_PARTS.filter(([, re]) => re.test(p));
  return found.length === 1 ? found[0]![0] : null;
}

/** A session with a start time inside the part (before 12, 12–20, from 20); untimed ones belong to none. */
export function inPart(w: Pick<Workout, 'startTime'>, part: DayPart): boolean {
  if (!w.startTime) return false;
  const hour = Number(w.startTime.slice(0, 2));
  return part === 'morning' ? hour < 12 : part === 'afternoon' ? hour >= 12 && hour < 20 : hour >= 20;
}

// ---------------------------------------------------------------------------
// Sessions
// ---------------------------------------------------------------------------

const SPORT_WORDS: readonly [Sport, RegExp][] = [
  ['brick', /\bbrick|transicion/],
  ['swim', /\bnata|\bnadar|piscina|\bnado\b/],
  ['bike', /\bbici|rodillo|ciclismo/],
  ['run', /rodaje|correr|\bcarrera\b|tirada|footing|trote|\brun\b/],
  ['strength', /fuerza|gimnasio|\bgym\b|pesas/],
  ['mobility', /movilidad|estiramientos|\byoga\b/],
];

/** Sports named in the text, in the order of SPORT_WORDS. */
export function sportsIn(text: string): Sport[] {
  const p = plain(text);
  return SPORT_WORDS.filter(([, re]) => re.test(p)).map(([sport]) => sport);
}

export function sportIn(text: string): Sport | null {
  return sportsIn(text)[0] ?? null;
}

const SPORT_LIST_GAP = new Set(['y', 'e', 'el', 'la', 'los', 'las', 'ni', 'o']);

/** Sports listed one after another ("el rodaje y la natación"), not one qualifying the other ("rodaje en bici"). */
export function listedSports(text: string): Sport[] {
  const tokens = [...plain(text).matchAll(/[a-z0-9]+/g)].map((m) => m[0]);
  const found: Sport[] = [];
  let gap = true;
  for (const token of tokens) {
    const sport = SPORT_WORDS.find(([, re]) => re.test(token))?.[0];
    if (sport) {
      if (!gap) break;
      if (!found.includes(sport)) found.push(sport);
      gap = false;
    } else if (found.length === 0) {
      gap = true;
    } else if (SPORT_LIST_GAP.has(token)) {
      gap = true;
    } else break;
  }
  return found;
}

/** Words of 5+ letters of the message that appear in the title ("series", "umbral", "tirada"…). */
function titleScore(w: Workout, text: string): number {
  const title = plain(w.title);
  return plain(text)
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length >= 5 && title.includes(word)).length;
}

/** What reading the plan needs: today and the workouts. */
export type PlanView = Pick<EditContext, 'today' | 'workouts'>;

export function editable(ctx: PlanView): Workout[] {
  const last = addDays(ctx.today, WINDOW_DAYS - 1);
  return ctx.workouts
    .filter((w) => w.status === 'planned' && w.sport !== 'rest' && w.date >= ctx.today && w.date <= last)
    .sort((a, b) => a.date.localeCompare(b.date) || (a.startTime ?? '').localeCompare(b.startTime ?? ''));
}

export function ofSport(w: Workout, sport: Sport): boolean {
  return w.sport === sport || (sport === 'run' && w.sport === 'brick');
}

/** The one session the words point to (day, sport, title words), or null when none or ambiguous. */
export function findSession(ctx: PlanView, text: string, date: ISODate | null): Workout | null {
  let candidates = editable(ctx);
  if (date) candidates = candidates.filter((w) => w.date === date);
  const sport = sportIn(text);
  if (sport) {
    const bySport = candidates.filter((w) => ofSport(w, sport));
    if (bySport.length > 0) candidates = bySport;
    else if (!date) return null;
    // «Quita la natación de hoy» with only a run that day: never another sport's session, unless its title says so.
    else candidates = candidates.filter((w) => titleScore(w, text) > 0);
  }
  if (candidates.length <= 1) return candidates[0] ?? null;
  const scored = candidates.map((w) => ({ w, score: titleScore(w, text) }));
  const best = Math.max(...scored.map((s) => s.score));
  const top = scored.filter((s) => s.score === best);
  return best > 0 && top.length === 1 ? top[0]!.w : null;
}

/** When the words fit several sessions of one sport and no day says which: the next one not already on `avoid`. */
export function nextOfSport(ctx: EditContext, text: string, avoid: ISODate | null): Workout | null {
  const sport = sportIn(text);
  if (!sport) return null;
  return editable(ctx).find((w) => ofSport(w, sport) && w.date !== avoid) ?? null;
}

export const quoted = (w: Workout): string => `«${w.title}»`;

/** What the coach did not find, with that day's sessions so the athlete can say which. */
export function notFound(what: string, date: ISODate | null, ctx: EditContext): EditResult {
  const { today } = ctx;
  if (!date) {
    return {
      changes: [],
      summary: `No encuentro ${what} en los próximos 7 días que pueda cambiar. Dime el día y el deporte (por ejemplo, «mueve el rodaje del martes al jueves») y te lo preparo.`,
    };
  }
  const thatDay = editable(ctx).filter((w) => w.date === date);
  if (thatDay.length === 0) return { changes: [], summary: `${capitalized(dayLabel(date, today))} no tienes ningún entreno que cambiar.` };
  return { changes: [], summary: `No sé a cuál te refieres: ${dayLabel(date, today)} tienes ${thatDay.map(quoted).join(' y ')}. Dime cuál.` };
}
