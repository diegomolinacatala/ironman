/**
 * «¿Bajo la carga?»: the athlete decides, week by week, whether exams, stress,
 * stress that costs sleep or a heavy studies/work load lower the plan. Nothing
 * lowers the training load on its own (pure).
 *
 * - `relief` is stored per week in `profiles.week_questions.weeks[].relief`
 *   ('reduce' | 'keep'; absent = not asked yet), independent of the Sunday and
 *   Wednesday questions' `enabled` flag.
 * - The rules planner (`planner.ts`) applies the exam cut (−30/−40 %, no
 *   series the day before or on the exam day, maintenance strength), the
 *   stress-and-sleep cut (−10/−15 %), life stress (slower ramp, 2:1 cadence),
 *   the stress/work days (less volume, less quality) and «Tu contexto»'s
 *   studies/work load (up to −15 % of the automatic hours) only on a 'reduce'
 *   week. With reasons and no answer it plans the normal load and returns a
 *   `ReliefQuestion` for Hoy and the plan review to ask; with 'keep', the
 *   normal load and no question for that week.
 */
import { LIFE_LOAD_LABEL, LOAD_SUBJECT, lifeLoadFactor } from './athleteContext';
import { addDays, formatDayMedium, formatDuration, maxDate, minDate, startOfWeek } from './dates';
import { lifeEventLabel } from './labels';
import type { StressSleepSignal } from './stressSleep';
import type { AthleteContext, ISODate, LifeEvent, Profile, WeekRelief } from './types';

import { WEEK_RELIEFS } from './weekQuestions';

export type { WeekRelief } from './types';
export { WEEK_RELIEFS };

/** Why a week could be lighter. */
export type ReliefReason = 'exams' | 'stress_sleep' | 'life_load' | 'checkin_stress' | 'stress_event';

/** Life events whose load cut is the athlete's call (exams, stress, work peaks). Injuries, illness and overload are safety. */
export const RELIEF_EVENT_KINDS: readonly LifeEvent['kind'][] = ['exam', 'stress', 'work'];

/** Check-in stress (1–5) that counts as life stress. */
export const CHECKIN_STRESS_MIN = 4;

export interface ReliefDetail {
  reason: ReliefReason;
  /** One phrase with its figure: «Tienes exámenes (mar 1 – jue 3)», «Hoy marcaste estrés 4/5». */
  text: string;
}

export interface ReliefQuestion {
  weekStart: ISODate;
  reasons: ReliefReason[];
  details: ReliefDetail[];
  /** Week target at the normal load and with the relief (minutes). */
  normalMinutes: number;
  reducedMinutes: number;
  /** «Tienes exámenes (mar 1 – jue 3).» */
  context: string;
  /** «¿Bajo la carga? Te quito un 30 % (de 8h a 5h 35') y nada de series el día antes ni el día del examen.» */
  question: string;
}

export interface ReliefInputs {
  weekStart: ISODate;
  /** Life events of the week (any; only exams, stress and work count here). */
  events: readonly LifeEvent[];
  stressSleep?: (Pick<StressSleepSignal, 'level'> & Partial<Pick<StressSleepSignal, 'headline'>>) | null;
  checkinStress?: number | null;
  athleteContext?: AthleteContext | null;
  /** Automatic availability: «Tu contexto»'s load only shapes automatic hours. */
  auto: boolean;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** A stored value → WeekRelief, anything else → undefined. */
export function parseRelief(v: unknown): WeekRelief | undefined {
  return typeof v === 'string' && (WEEK_RELIEFS as readonly string[]).includes(v) ? (v as WeekRelief) : undefined;
}

/** The athlete's decision for the week of `weekStart` (whatever the questions' `enabled`), null = not asked yet. */
export function reliefFor(profile: Pick<Profile, 'weekQuestions'> | null | undefined, weekStart: ISODate): WeekRelief | null {
  const monday = startOfWeek(weekStart);
  return profile?.weekQuestions?.weeks.find((w) => w.weekStart === monday)?.relief ?? null;
}

/** `relief` read from a raw `profiles.week_questions` value (edge functions). */
export function reliefFromRaw(raw: unknown, weekStart: ISODate): WeekRelief | null {
  if (!isRecord(raw) || !Array.isArray(raw.weeks)) return null;
  const monday = startOfWeek(weekStart);
  const week = raw.weeks.find((w) => isRecord(w) && w.weekStart === monday);
  return isRecord(week) ? (parseRelief(week.relief) ?? null) : null;
}

/** The events the load cuts read: all of them on a 'reduce' week, else without exams, stress and work peaks. */
export function eventsForLoad(events: readonly LifeEvent[], relief: WeekRelief | null): LifeEvent[] {
  return relief === 'reduce' ? [...events] : events.filter((e) => !RELIEF_EVENT_KINDS.includes(e.kind));
}

function rangeText(e: LifeEvent, from: ISODate, to: ISODate): string {
  const start = maxDate(e.startDate, from);
  const end = minDate(e.endDate, to);
  return start === end ? formatDayMedium(start) : `${formatDayMedium(start)} – ${formatDayMedium(end)}`;
}

/** Every reason the week of `weekStart` could be lighter, each with its figure (empty = nothing to ask). */
export function reliefDetails(input: ReliefInputs): ReliefDetail[] {
  const from = startOfWeek(input.weekStart);
  const to = addDays(from, 6);
  const inWeek = input.events.filter((e) => e.startDate <= to && e.endDate >= from);
  const out: ReliefDetail[] = [];
  const exams = inWeek.filter((e) => e.kind === 'exam');
  if (exams.length > 0) out.push({ reason: 'exams', text: `Tienes exámenes (${exams.map((e) => rangeText(e, from, to)).join(', ')})` });
  if (input.stressSleep) {
    const headline = input.stressSleep.headline?.trim();
    out.push({ reason: 'stress_sleep', text: headline ? `${headline}` : 'El estrés te está quitando sueño' });
  }
  const ctx = input.athleteContext;
  const factor = input.auto ? lifeLoadFactor(ctx) : 1;
  if (factor < 1 && ctx?.occupation && ctx.load) {
    out.push({ reason: 'life_load', text: `Tienes ${LOAD_SUBJECT[ctx.occupation]} con carga ${LIFE_LOAD_LABEL[ctx.load].toLowerCase()}` });
  }
  if (typeof input.checkinStress === 'number' && input.checkinStress >= CHECKIN_STRESS_MIN) {
    out.push({ reason: 'checkin_stress', text: `Hoy marcaste estrés ${input.checkinStress}/5 en el check-in` });
  }
  for (const e of inWeek.filter((x) => x.kind === 'stress' || x.kind === 'work')) {
    const title = e.title.trim() && e.title.trim().toLowerCase() !== lifeEventLabel(e.kind).toLowerCase() ? `«${e.title.trim()}»` : e.kind === 'work' ? 'un pico de trabajo' : 'estrés';
    out.push({ reason: 'stress_event', text: `Tienes ${title} (${rangeText(e, from, to)}, intensidad ${e.severity}/3)` });
  }
  return out;
}

function round5(n: number): number {
  return Math.round(n / 5) * 5;
}

function sentenceCase(s: string): string {
  return s ? s[0]!.toUpperCase() + s.slice(1) : s;
}

function joinList(parts: readonly string[]): string {
  return parts.length <= 1 ? (parts[0] ?? '') : `${parts.slice(0, -1).join(', ')} y ${parts[parts.length - 1]}`;
}

/** The question for a week with reasons and no answer; null without reasons. */
export function reliefQuestionOf(weekStart: ISODate, details: readonly ReliefDetail[], normalMinutes: number, reducedMinutes: number): ReliefQuestion | null {
  if (details.length === 0) return null;
  const reasons = [...new Set(details.map((d) => d.reason))];
  const normal = Math.max(0, Math.round(normalMinutes));
  const reduced = Math.max(0, Math.min(normal, Math.round(reducedMinutes)));
  const pct = normal > 0 ? Math.round(((normal - reduced) / normal) * 100) : 0;
  const offers: string[] = [];
  if (pct >= 3) offers.push(`te quito un ${pct} % (de ${formatDuration(round5(normal))} a ${formatDuration(round5(reduced))})`);
  if (reasons.includes('exams')) offers.push('nada de series el día antes ni el día del examen');
  if (offers.length === 0) offers.push('subo la carga más despacio y con menos calidad');
  const context = `${sentenceCase(joinList(details.map((d, i) => (i === 0 ? d.text : d.text.charAt(0).toLowerCase() + d.text.slice(1)))))}.`;
  return {
    weekStart: startOfWeek(weekStart),
    reasons,
    details: [...details],
    normalMinutes: normal,
    reducedMinutes: reduced,
    context,
    question: `¿Bajo la carga? ${sentenceCase(joinList(offers))}.`,
  };
}

/** «Exámenes esta semana: mantengo tu carga normal (te pregunto si quieres bajarla).» for the plan summary. */
export function reliefSummaryNote(question: ReliefQuestion | null, relief: WeekRelief | null, hasReasons: boolean): string | null {
  if (relief === 'keep' && hasReasons) return 'Mantengo tu carga normal esta semana, como me dijiste.';
  if (relief === null && question) return `${question.context.replace(/\.$/, '')}: mantengo tu carga normal. Si quieres que la baje, te lo pregunto en Hoy.`;
  return null;
}
