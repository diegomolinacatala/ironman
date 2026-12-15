/**
 * Days (or hours) the athlete says they cannot train (docs/COACH.md §4.4): «el
 * domingo tengo una boda», «el jueves no puedo», «el sábado pádel a las 19:00».
 * Worked out by code from the message, because a small model moved the long
 * ride from Saturday TO the wedding Sunday.
 *
 * Blocking too much is as bad as not blocking: a dinner leaves the morning
 * free, an exam never cuts the plan on its own (the athlete decides, see
 * ARCHITECTURE §28), «no puedo llevar la bici» says nothing about the day and a
 * trip is adapted, not cancelled. So each thing blocks only what it takes. Pure.
 */
import { datesBetween, timeToMinutes } from '../dates.ts';
import { dayLabel } from '../planning/agenda.ts';
import type { ISODate } from '../types.ts';
import { resolveDates } from './when.ts';

/** A day (whole) or a stretch of it the athlete cannot use. */
export interface BlockedSlot {
  date: ISODate;
  /** Minutes from midnight; both null = the whole day. */
  from: number | null;
  to: number | null;
  /** The thing that blocks it, as the athlete said it («boda»); empty for a plain «no puedo». */
  why: string;
}

interface Obstacle {
  re: RegExp;
  /** What it takes when no hour is said: the whole day, its usual hours, or nothing (too little is known). */
  usual: 'day' | { from: number; to: number } | null;
  /** An hour up to this one, without «de la mañana», is in the afternoon («pádel a las 7» = 19:00). */
  pmUpTo: number;
}

const hm = (hour: number, minute = 0): number => hour * 60 + minute;

const DAY_END = hm(24);
const OBSTACLES: readonly Obstacle[] = [
  { re: /\b(boda|funeral|entierro|bautizo|comunion|mudanza|excursion|compromiso)\b/, usual: 'day', pmUpTo: 7 },
  { re: /\b(cena|fiesta|concierto)\b/, usual: { from: hm(20), to: DAY_END }, pmUpTo: 11 },
  { re: /\b(comida|almuerzo|barbacoa)\b/, usual: { from: hm(13, 30), to: hm(17) }, pmUpTo: 5 },
  { re: /\b(padel|tenis|partido|futbol|pachanga)\b/, usual: null, pmUpTo: 8 },
  { re: /\b(examen|reunion|cita|medico|dentista|fisio|cumpleanos|evento)\b/, usual: null, pmUpTo: 7 },
];

const DAY_WORD = '(?:el|la|este|esta|hoy|manana|pasado|ningun|lunes|martes|miercoles|jueves|viernes|sabado|domingo)';
/**
 * «El jueves no puedo», «no puedo el jueves», «no voy a poder entrenar». Never «no puedo
 * correr / llevar la bici / ir con Nico»: that is about one thing, not about the day.
 */
const CANNOT_RE = new RegExp(
  `\\bno\\s+(?:puedo|podre|voy\\s+a\\s+poder|podria)(?=\\s*$|\\s+(?:${DAY_WORD}\\b|ni\\b|a\\s+las\\b|por\\s+la\\b|porque\\b|que\\s+tengo\\b|pasal|muevel|ponl|quital|entrenar\\b(?!\\s+con\\b)|hacer\\s+(?:nada|deporte|la\\s+sesion|el\\s+entreno|el\\s+entrenamiento)\\b))`,
);

const TIME_RE = /\b(?:a\s+las?\s+(\d{1,2})(?::(\d{2}))?|(\d{1,2}):(\d{2})|(\d{1,2})\s?h)\b/;
const RANGE_RE = /\bde\s+(\d{1,2})(?::(\d{2}))?\s+a\s+(\d{1,2})(?::(\d{2}))?\b/;
const MORNING_RE = /\b(?:de|por)\s+la\s+manana\b/;
const AFTERNOON_RE = /\b(?:de|por)\s+la\s+tarde\b/;
const NIGHT_RE = /\b(?:de|por)\s+la\s+noche\b/;
/** A stretch of the day when only the start is said. */
const DEFAULT_SLOT_MIN = 90;
const NOON = 12;
const HOURS = 24;
/** Nobody has a meeting from 5 to 7 in the morning. */
const RANGE_PM_UP_TO = 6;
const CANNOT_PM_UP_TO = 7;
/** A clause this short that only names a day goes with the next one. */
const SHORT_DATE_CLAUSE = 25;
/** «Pásalo al viernes»: where a session goes, not when the athlete is busy. */
const DESTINATION_RE = /\b(?:al|a|para\s+el|para)\s*$/;
/** Days said together: «ni el jueves ni el viernes». */
const JOINED_RE = /^[\s,]*(?:(?:ni|y|o|tampoco)\s*)?$/;

/** Length-preserving fold (indexes match the original text). */
const fold = (text: string): string =>
  text.toLowerCase().replace(/[áàä]/g, 'a').replace(/[éèë]/g, 'e').replace(/[íìï]/g, 'i').replace(/[óòö]/g, 'o').replace(/[úùü]/g, 'u').replace(/ñ/g, 'n');

interface Stretch {
  from: number;
  to: number;
}

function rangeOf(clause: string): Stretch | null {
  const m = RANGE_RE.exec(clause);
  if (!m) return null;
  const [a, b] = [Number(m[1]), Number(m[3])];
  if (a >= HOURS || b > HOURS) return null;
  const pm = a <= RANGE_PM_UP_TO && a < b && !MORNING_RE.test(clause);
  const start = pm ? a + NOON : a;
  const end = pm || b <= a ? b + NOON : b;
  return end > start && end <= HOURS ? { from: hm(start, Number(m[2] ?? 0)), to: hm(end, Number(m[4] ?? 0)) } : null;
}

function hourOf(clause: string, pmUpTo: number): Stretch | null {
  const m = TIME_RE.exec(clause);
  if (!m) return null;
  const hour = Number(m[1] ?? m[3] ?? m[5]);
  if (hour >= HOURS) return null;
  const said = AFTERNOON_RE.test(clause) || NIGHT_RE.test(clause);
  const later = hour > 0 && hour < NOON && (said || (hour <= pmUpTo && !MORNING_RE.test(clause)));
  const from = hm(later ? hour + NOON : hour, Number(m[2] ?? m[4] ?? 0));
  return { from, to: Math.min(from + DEFAULT_SLOT_MIN, DAY_END) };
}

function partOf(clause: string): Stretch | null {
  if (MORNING_RE.test(clause)) return { from: 0, to: hm(14) };
  if (AFTERNOON_RE.test(clause)) return { from: hm(14), to: hm(20, 30) };
  return NIGHT_RE.test(clause) ? { from: hm(20), to: DAY_END } : null;
}

interface Found {
  at: number;
  end: number;
  why: string;
  /** Null = the whole day. */
  stretch: Stretch | null;
}

/** «Excursión en bici»: that is training, not an obstacle. */
const TRAINING_RE = /\b(?:en\s+bici\w*|en\s+mtb|corriendo|nadando|entren\w+|rodillo|rodaje|triatlon|carrera\s+popular)\b/;
/** «Antes de la boda puedo correr»: the hour around it, not the thing itself. */
const AROUND_RE = /\b(?:antes|despues|tras)\s+(?:de\s+)?(?:la\s+|el\s+|del\s+|mi\s+|una?\s+)?$/;

/** What takes time in this clause, and how much of the day. */
function obstacleIn(clause: string): Found | null {
  for (const o of OBSTACLES) {
    const m = o.re.exec(clause);
    if (!m || AROUND_RE.test(clause.slice(0, m.index)) || (o.usual === 'day' && /excursion/.test(m[1]) && TRAINING_RE.test(clause))) continue;
    const stretch = rangeOf(clause) ?? hourOf(clause, o.pmUpTo) ?? partOf(clause);
    if (!stretch && o.usual === null) return null;
    return { at: m.index, end: m.index + m[0].length, why: m[1], stretch: stretch ?? (o.usual === 'day' ? null : o.usual) };
  }
  const m = CANNOT_RE.exec(clause);
  return m ? { at: m.index, end: m.index + m[0].length, why: '', stretch: rangeOf(clause) ?? hourOf(clause, CANNOT_PM_UP_TO) ?? partOf(clause) } : null;
}

interface Mention {
  at: number;
  end: number;
  days: ISODate[];
}

function mentionsIn(clause: string, today: ISODate): Mention[] {
  let cursor = 0;
  const all = resolveDates(clause, today).map((m) => {
    const at = clause.indexOf(m.text, cursor);
    cursor = at + m.text.length;
    return { at, end: cursor, days: m.endDate ? datesBetween(m.date, m.endDate) : [m.date] };
  });
  const usable = all.filter((m) => !DESTINATION_RE.test(fold(clause.slice(0, m.at))));
  // «La semana que viene tengo un examen el jueves»: the Thursday, not the week.
  return usable.filter((m) => m.days.length === 1 || !usable.some((o) => o !== m && o.days.length === 1 && m.days.includes(o.days[0])));
}

/** The day the obstacle is on: the closest one named, with the days said together with it. */
function daysFor(found: Found, mentions: readonly Mention[], clause: string): ISODate[] {
  if (mentions.length === 0) return [];
  const distance = (m: Mention): number => (m.end <= found.at ? found.at - m.end : Math.max(0, m.at - found.end));
  const nearest = mentions.reduce((a, b) => (distance(b) < distance(a) ? b : a));
  const index = mentions.indexOf(nearest);
  const joined = (a: Mention, b: Mention): boolean => JOINED_RE.test(fold(clause.slice(a.end, b.at)));
  let first = index;
  let last = index;
  while (first > 0 && joined(mentions[first - 1], mentions[first])) first -= 1;
  while (last < mentions.length - 1 && joined(mentions[last], mentions[last + 1])) last += 1;
  return mentions.slice(first, last + 1).flatMap((m) => m.days);
}

/** The days the message says the athlete cannot train, with the stretch when it does not take the whole day. */
export function blockedSlots(message: string, today: ISODate): BlockedSlot[] {
  const clauses = message.split(/[,;!?\n]+|\.(?!\d)/);
  const slots = clauses.flatMap((clause, i) => {
    const found = obstacleIn(fold(clause));
    if (!found) return [];
    const own = daysFor(found, mentionsIn(clause, today), clause);
    // «El sábado, tengo una boda»: the day is the short clause before.
    const before = i > 0 && clauses[i - 1].trim().length <= SHORT_DATE_CLAUSE ? mentionsIn(clauses[i - 1], today).flatMap((m) => m.days) : [];
    return (own.length > 0 ? own : before)
      .filter((date) => date >= today)
      .map((date) => ({ date, from: found.stretch?.from ?? null, to: found.stretch?.to ?? null, why: found.why }));
  });
  return slots.filter((s, i) => slots.findIndex((o) => o.date === s.date && o.from === s.from && o.to === s.to) === i);
}

const clock = (minutes: number): string => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

/** «domingo 20 dic» or «sábado 19 dic de 19:00 a 20:30». */
export function describeSlot(slot: BlockedSlot): string {
  const day = dayLabel(slot.date);
  return slot.from === null || slot.to === null ? day : `${day} de ${clock(slot.from)} a ${clock(slot.to)}`;
}

/** Does a session on `date` at `startTime` for `durationMin` minutes land on the blocked day or stretch? */
export function hitsBlocked(slot: BlockedSlot, date: ISODate, startTime: string | null | undefined, durationMin: number): boolean {
  if (slot.date !== date) return false;
  if (slot.from === null || slot.to === null) return true;
  if (!startTime) return false;
  const start = timeToMinutes(startTime);
  return start < slot.to && start + durationMin > slot.from;
}

/** « (boda)», or nothing for a plain «no puedo». */
export const whyText = (slot: BlockedSlot): string => (slot.why ? ` (${slot.why})` : '');

const listed = (slots: readonly BlockedSlot[]): string => slots.map((s) => `${describeSlot(s)}${whyText(s)}`).join('; ');

/** The order given to the model: whole days («NO PUEDE entrenar: domingo 20…») and busy hours. */
export function blockedDirective(slots: readonly BlockedSlot[]): string {
  const days = slots.filter((s) => s.from === null);
  const hours = slots.filter((s) => s.from !== null);
  return [
    days.length > 0
      ? `NO PUEDE entrenar: ${listed(days)}. No pongas ninguna sesión ese día: ni add, ni move, ni update que la deje ahí. Si tiene sesiones planificadas ese día, propón moverlas a otro día o quitarlas.`
      : '',
    hours.length > 0
      ? `HORAS OCUPADAS: ${listed(hours)}. No pongas ninguna sesión en esa franja; el resto del día está libre. Solo toca una sesión de ese día si cae en esa franja, y lo primero es otra hora del mismo día.`
      : '',
  ]
    .filter(Boolean)
    .join(' ');
}
