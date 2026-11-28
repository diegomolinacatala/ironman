import { addDays, maxDate } from '@/domain/dates';
import { isImportedWeek } from '@/domain/planImport';
import { planWeek } from '@/domain/planner';
import { replanForRelief } from '@/domain/replanRelief';
import type { ReplanResult } from '@/domain/replanCore';
import type { ISODate, Profile } from '@/domain/types';
import type { ReliefQuestion } from '@/domain/weekRelief';

import { plannerInputFor } from './usePlanWeek';
import type { WeekData } from './useWeekData';

/**
 * «¿Bajo la carga?» for the week of `weekStart` (domain/weekRelief.ts): the planner's question
 * when the week has exams, stress, stress costing sleep or a heavy studies/work load and the
 * athlete has not answered yet; null otherwise (answered, a past week, an imported plan).
 */
export function weekReliefQuestion(weekStart: ISODate, data: WeekData, nowMinutes: number): ReliefQuestion | null {
  if (!data.profile || data.isLoading || addDays(weekStart, 6) < data.today) return null;
  if (isImportedWeek(data.workouts, weekStart)) return null;
  return planWeek(plannerInputFor(weekStart, data, nowMinutes, data.profile)).reliefQuestion;
}

/** The week still has planned sessions to ease (from today): «Sí, bájala» re-plans them instead of planning anew. */
export function hasSessionsToEase(weekStart: ISODate, data: Pick<WeekData, 'workouts' | 'today'>): boolean {
  const from = maxDate(weekStart, data.today);
  return data.workouts.some((w) => w.status === 'planned' && w.sport !== 'rest' && w.date >= from && w.date <= addDays(weekStart, 6));
}

/** The lighter week as a re-plan of its sessions (a proposal the athlete reviews). */
export function reliefReplan(weekStart: ISODate, data: WeekData, profile: Profile, question: ReliefQuestion): ReplanResult {
  return replanForRelief({
    today: maxDate(weekStart, data.today),
    weekWorkouts: data.workouts,
    profile,
    busyBlocks: data.busyBlocks,
    lifeEvents: data.lifeEvents,
    jointSessions: data.jointSessions,
    races: data.races,
    fitnessWeeklyMinutes: data.fitnessMinutes,
    question,
  });
}
