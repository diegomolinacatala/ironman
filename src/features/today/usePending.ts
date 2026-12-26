import { useMemo } from 'react';

import { injuryToCheck } from '@/domain/injuryCheck';
import { useNewcomer } from '@/features/guide/stage';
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
 * on their own: invites and proposals, «¿Bajo la carga?», the adaptation offer and the week question,
 * plus the follow-up of a logged injury.
 */
export function usePending(data: TodayData): PendingState {
  const week = useWeekData(data.weekStart);
  const adapt = useAdaptNudge(data.today, data.checkinDone);
  const question = useTodayQuestion(data.today);
  const reliefDue = useMemo(
    () => weekReliefQuestion(data.weekStart, week, minutesNow()) != null,
    // planWeek is pure: only the inputs it reads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data.weekStart, week.profile, week.workouts, week.lifeEvents, week.busyBlocks, week.jointSessions, week.races, week.weekPlan, week.stressSleep, week.checkinStress, week.isLoading, week.today],
  );
  const flags = usePendingFlags();
  const newcomer = useNewcomer();
  const injury = flags ? injuryToCheck(week.lifeEvents, data.today, flags.injuryAsked ?? {}) : null;
  const showAdapt = !newcomer && Boolean(adapt.nudge || adapt.message);
  // Coming back after a week away is one question, not three.
  const returning = showAdapt && adapt.nudge?.kind === 'return';
  const settled = !data.isLoading;
  const items = settled
    ? rankPending({
        invites: data.invites,
        proposals: data.proposals,
        injury,
        relief: reliefDue && !returning,
        // Whoever has just arrived does not know yet that a session is marked as done: it would only scold.
        adapt: showAdapt,
        question: returning ? null : (question?.kind ?? null),
      })
    : [];
  return { items, weekStart: data.weekStart, week, adapt, question };
}
