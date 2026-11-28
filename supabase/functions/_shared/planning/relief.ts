/**
 * «¿Bajo la carga?» in the planning context (the app's src/domain/weekRelief.ts):
 * exams, stress, stress costing sleep, stress/work events and a heavy
 * studies/work load never lower a week on their own. Per week: the athlete's
 * stored decision ('reduce' | 'keep' | null = not asked yet) and the reasons
 * to ask, each with its figure. The AI coach and Claude read it: with null
 * they plan the normal load and ask; 'reduce' = the lighter week; 'keep' =
 * normal load, never asked again that week.
 */
import { addDays, startOfWeek } from '../dates.ts';
import type { DailyCheckin, ISODate, LifeEvent, Profile, WeekRelief } from '../types.ts';
import { LIFE_LOAD_LABEL, LOAD_SUBJECT, lifeLoadFactor } from './domain/athleteContext.ts';
import { manualWeeklyHours } from './domain/season.ts';
import type { StressSleepView } from './wellness.ts';

export type ReliefReason = 'exams' | 'stress_sleep' | 'life_load' | 'checkin_stress' | 'stress_event';

export interface ReliefView {
  weekStart: ISODate;
  /** The athlete's answer: 'reduce' (lighter week), 'keep' (normal load) or null (not asked yet). */
  decision: WeekRelief | null;
  /** Why the week could be lighter, with its figure; empty = nothing to ask. */
  reasons: { reason: ReliefReason; detail: string }[];
}

/** Check-in stress (1–5) that counts as life stress (as in the app). */
const CHECKIN_STRESS_MIN = 4;

function overlaps(e: LifeEvent, from: ISODate, to: ISODate): boolean {
  return e.startDate <= to && e.endDate >= from;
}

export function reliefView(input: {
  weekStart: ISODate;
  today: ISODate;
  profile: Pick<Profile, 'weekReliefs' | 'athleteContext' | 'availability'>;
  events: readonly LifeEvent[];
  checkins: readonly Pick<DailyCheckin, 'date' | 'stress'>[];
  stressSleep: StressSleepView | null;
}): ReliefView {
  const from = startOfWeek(input.weekStart);
  const to = addDays(from, 6);
  const near = from <= addDays(startOfWeek(input.today), 7);
  const reasons: ReliefView['reasons'] = [];
  const week = input.events.filter((e) => overlaps(e, from, to));
  const exams = week.filter((e) => e.kind === 'exam');
  if (exams.length > 0) reasons.push({ reason: 'exams', detail: `exámenes ${exams.map((e) => `${e.startDate}..${e.endDate} (intensidad ${e.severity}/3)`).join(', ')}` });
  // Today's signals only shape this week and the next (like the app).
  if (near && input.stressSleep) reasons.push({ reason: 'stress_sleep', detail: input.stressSleep.message });
  const ctx = input.profile.athleteContext;
  const factor = manualWeeklyHours(input.profile.availability) === null ? lifeLoadFactor(ctx) : 1;
  if (factor < 1 && ctx?.occupation && ctx.load) {
    reasons.push({ reason: 'life_load', detail: `${LOAD_SUBJECT[ctx.occupation]} con carga ${LIFE_LOAD_LABEL[ctx.load].toLowerCase()}: hasta un ${Math.round((1 - factor) * 100)} % menos de horas si lo pide` });
  }
  const stress = input.checkins.find((c) => c.date === input.today)?.stress ?? null;
  if (near && typeof stress === 'number' && stress >= CHECKIN_STRESS_MIN) reasons.push({ reason: 'checkin_stress', detail: `estrés ${stress}/5 en el check-in de hoy` });
  for (const e of week.filter((x) => x.kind === 'stress' || x.kind === 'work')) {
    reasons.push({ reason: 'stress_event', detail: `${e.kind === 'work' ? 'pico de trabajo' : 'estrés'} «${e.title}» ${e.startDate}..${e.endDate} (intensidad ${e.severity}/3)` });
  }
  return { weekStart: from, decision: input.profile.weekReliefs?.[from] ?? null, reasons };
}
