import { useMemo } from 'react';

import { useProfile } from '@/data/queries';
import { injuryToCheck } from '@/domain/injuryCheck';
import { shouldShowContextPrompt } from '@/features/context/interviewModel';
import { useTodayQuestion, type TodayQuestion } from '@/features/weekQuestions/TodayQuestions';
import { minutesNow } from '@/features/week/usePlanWeek';
import { useWeekData, type WeekData } from '@/features/week/useWeekData';
import { weekReliefQuestion } from '@/features/week/weekReliefModel';

import { rankPending, type PendingItem } from './pending';
import { usePendingFlags } from './pendingFlags';
import { useAdaptNudge } from './useAdaptNudge';
import type { TodayData } from './useTodayData';

export interface PendingState {
  items: PendingItem[];
  weekStart: string;
  week: WeekData;
  adapt: ReturnType<typeof useAdaptNudge>;
  question: TodayQuestion | null;
}

/**
 * Everything that waits for an answer, ranked (see `pending.ts`). Gathers what the old cards read
 * on their own: invites and proposals, «¿Bajo la carga?», the adaptation offer, the week question
 * and the «Tu contexto» interview, plus the follow-up of a logged injury.
 */
export function usePending(data: TodayData): PendingState {
  const week = useWeekData(data.weekStart);
  const adapt = useAdaptNudge(data.today, data.checkinDone);
  const question = useTodayQuestion(data.today);
  const profile = useProfile().data ?? null;
  const reliefDue = useMemo(
    () => weekReliefQuestion(data.weekStart, week, minutesNow()) != null,
    // planWeek is pure: only the inputs it reads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data.weekStart, week.profile, week.workouts, week.lifeEvents, week.busyBlocks, week.jointSessions, week.races, week.weekPlan, week.stressSleep, week.checkinStress, week.isLoading, week.today],
  );
  const flags = usePendingFlags();
  const injury = flags ? injuryToCheck(week.lifeEvents, data.today, flags.injuryAsked ?? {}) : null;
  const settled = !data.isLoading;
  const items = settled
    ? rankPending({
        invites: data.invites,
        proposals: data.proposals,
        injury,
        relief: reliefDue,
        adapt: Boolean(adapt.nudge || adapt.message),
        question: question?.kind ?? null,
        context: profile != null && shouldShowContextPrompt(profile.athleteContext),
      })
    : [];
  return { items, weekStart: data.weekStart, week, adapt, question };
}
