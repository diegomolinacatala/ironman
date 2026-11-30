import { router } from 'expo-router';
import { useMemo, useState } from 'react';

import type { ISODate, Profile, WeekRelief } from '@/domain/types';
import { withAnswers } from '@/domain/weekQuestions';
import type { ReliefReason } from '@/domain/weekRelief';
import { useCreateProposal, useUpdateProfile } from '@/data/queries';
import { errorMessage, logger } from '@/lib/logger';
import { AnswerChips, QuestionCard } from '@/features/weekQuestions/QuestionCard';
import { notify } from '@/features/workouts/confirm';
import { Button, type IconName } from '@/ui';

import { minutesNow, usePlanWeek } from './usePlanWeek';
import { useWeekData, type WeekData } from './useWeekData';
import { hasSessionsToEase, reliefReplan, weekReliefQuestion } from './weekReliefModel';

const ICONS: Readonly<Record<ReliefReason, IconName>> = {
  exams: 'book',
  stress_sleep: 'moon',
  life_load: 'briefcase',
  checkin_stress: 'stress',
  stress_event: 'stress',
};

export interface WeekReliefCardProps {
  weekStart: ISODate;
  data: WeekData;
  /**
   * After «Sí, bájala» is stored: what to propose instead of the default (re-plan the week's
   * sessions, or plan it anew when it is empty). The plan review passes «discard this proposal
   * and plan the week again».
   */
  onReduced?: (data: WeekData) => Promise<void>;
  testID?: string;
}

/**
 * «¿Bajo la carga?» (domain/weekRelief.ts): exams, stress, stress costing sleep or a heavy
 * studies/work load never lower the plan on their own. One calm card asks, with each reason's
 * figure and what the relief would do. «Sí, bájala» stores 'reduce' and offers the lighter week
 * as a proposal (the athlete still accepts it); «No, puedo con todo» stores 'keep'. Either way
 * the week is not asked again.
 */
export function WeekReliefCard({ weekStart, data, onReduced, testID = 'week-relief' }: WeekReliefCardProps) {
  const update = useUpdateProfile();
  const create = useCreateProposal();
  const planner = usePlanWeek();
  const [saving, setSaving] = useState<WeekRelief | null>(null);
  const question = useMemo(
    () => weekReliefQuestion(weekStart, data, minutesNow()),
    // planWeek is pure: only the inputs it reads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [weekStart, data.profile, data.workouts, data.lifeEvents, data.busyBlocks, data.jointSessions, data.races, data.weekPlan, data.stressSleep, data.checkinStress, data.isLoading, data.today],
  );
  if (!question || !data.profile) return null;

  const save = async (relief: WeekRelief): Promise<Profile | null> => {
    try {
      return await update.mutateAsync({ weekQuestions: withAnswers(data.profile?.weekQuestions, weekStart, { relief, reliefUntil: question.until > question.weekStart ? question.until : undefined }) });
    } catch (error) {
      logger.warn('week relief save failed', error);
      notify('No se pudo guardar', errorMessage(error));
      return null;
    }
  };

  const propose = async (next: WeekData, profile: Profile) => {
    if (onReduced) return onReduced(next);
    if (!hasSessionsToEase(weekStart, next)) return planner.plan(weekStart, next);
    const result = reliefReplan(weekStart, next, profile, question);
    if (result.failures.length > 0) logger.warn('week relief: changes left out', result.failures);
    if (result.changes.length === 0) {
      notify('Apuntado', result.summary);
      return;
    }
    const proposal = await create.mutateAsync({ kind: 'replan', source: 'rules', weekStart, summary: result.summary, changes: result.changes });
    router.push(`/proposal/${proposal.id}`);
  };

  const answer = async (relief: WeekRelief) => {
    setSaving(relief);
    try {
      const saved = await save(relief);
      if (saved && relief === 'reduce') await propose({ ...data, profile: saved }, saved);
    } catch (error) {
      logger.warn('week relief proposal failed', error);
      notify('No se pudo preparar la semana', errorMessage(error));
    } finally {
      setSaving(null);
    }
  };

  return (
    <QuestionCard testID={testID} icon={ICONS[question.reasons[0] ?? 'stress_event']} title={question.context} detail={question.question}>
      <AnswerChips>
        <Button label="Sí, bájala" size="sm" loading={saving === 'reduce' || planner.busy} disabled={saving !== null} onPress={() => void answer('reduce')} />
        <Button label="No, puedo con todo" size="sm" variant="ghost" loading={saving === 'keep'} disabled={saving !== null} onPress={() => void answer('keep')} />
      </AnswerChips>
    </QuestionCard>
  );
}

/** The card for a week the screen has not loaded (Hoy, the plan review). */
export function WeekReliefFor({ weekStart, onReduced, testID }: Omit<WeekReliefCardProps, 'data'>) {
  const data = useWeekData(weekStart);
  return <WeekReliefCard weekStart={weekStart} data={data} onReduced={onReduced} testID={testID} />;
}
