/**
 * Follow-up of a logged injury: every few days, and on its last day, the app asks whether it is
 * still there and for how much longer, and moves its end date with the answer (the plan is then
 * re-arranged around the new dates). Pure.
 */
import { addDays, diffDays, maxDate, minDate } from './dates';
import type { ISODate, LifeEvent, LifeEventDraft, UUID } from './types';

export const INJURY_CHECK = {
  /** Days between two questions while the injury lasts. */
  everyDays: 3,
  /** Days after its end the question is still asked if it went unanswered. */
  graceDays: 2,
  /** `life_events` allows at most this many days from start to end. */
  maxDays: 120,
} as const;

/** «3 días más», «1 semana más», «2 semanas más». */
export const INJURY_EXTENSIONS = [3, 7, 14] as const;
export type InjuryAnswer = 'recovered' | (typeof INJURY_EXTENSIONS)[number];

/** The injury to ask about today (the oldest one that is due), or null. `asked`: event id → last day asked. */
export function injuryToCheck(events: readonly LifeEvent[], today: ISODate, asked: Readonly<Record<UUID, ISODate>>): LifeEvent | null {
  const due = events
    .filter((e) => e.kind === 'injury' && e.startDate <= today && today <= addDays(e.endDate, INJURY_CHECK.graceDays))
    .filter((e) => {
      const last = asked[e.id];
      // Its last day (or already over) and not asked since: «¿ya estás bien?».
      if (today >= e.endDate) return last === undefined || last < e.endDate;
      return diffDays(today, last ?? e.startDate) >= INJURY_CHECK.everyDays;
    })
    .sort((a, b) => a.startDate.localeCompare(b.startDate));
  return due[0] ?? null;
}

/** New end date for the answer: yesterday when recovered, today + n days when it goes on. */
export function injuryAnswerPatch(event: LifeEvent, today: ISODate, answer: InjuryAnswer): Pick<LifeEventDraft, 'endDate'> {
  if (answer === 'recovered') return { endDate: maxDate(event.startDate, addDays(today, -1)) };
  return { endDate: minDate(addDays(today, answer), addDays(event.startDate, INJURY_CHECK.maxDays)) };
}
