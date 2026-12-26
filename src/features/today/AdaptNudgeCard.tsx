import { router } from 'expo-router';

import type { ISODate } from '@/domain/types';
import { AnswerChips, QuestionCard } from '@/features/weekQuestions/QuestionCard';
import { Button, Text } from '@/ui';

import { BREATHING_PATH } from '../stress/breathingModel';
import { useAdaptNudge } from './useAdaptNudge';

export type AdaptController = ReturnType<typeof useAdaptNudge>;

/**
 * Hoy's quiet offer to adapt the plan by itself: today's hard session when the watch says the
 * athlete is tired (no check-in yet), stress that is costing sleep (ease the next days and
 * breathe), a key session missed in the last two days, or a soft week after one without training. «Ahora no» hides it for the day; the
 * change is a proposal the athlete reviews.
 */
export function AdaptNudgeView({ controller }: { controller: AdaptController }) {
  const { nudge, run, dismiss, busy, message } = controller;
  if (!nudge && !message) return null;
  const breathe = nudge?.kind === 'stress';
  return (
    <QuestionCard testID="adapt-nudge" title={nudge?.title ?? (message as string)} detail={nudge?.detail ?? null}>
      {nudge && message ? (
        <Text variant="callout" color="textMuted">
          {message}
        </Text>
      ) : null}
      {nudge ? (
        <AnswerChips>
          {nudge.action ? <Button label={nudge.action} size="sm" loading={busy} onPress={() => void run()} /> : null}
          {breathe ? (
            <Button
              label="Respirar 3 min"
              size="sm"
              variant={nudge.action ? 'secondary' : 'primary'}
              onPress={() => router.push(BREATHING_PATH)}
            />
          ) : null}
          {nudge.kind === 'return' ? (
            <Button label="Tengo molestias" size="sm" variant="secondary" onPress={() => router.push('/event/edit?kind=injury')} />
          ) : null}
          <Button label="Ahora no" size="sm" variant="ghost" onPress={dismiss} />
        </AnswerChips>
      ) : null}
    </QuestionCard>
  );
}

/** The same block with its own hook (tests and screens that do not rank pending things). */
export function AdaptNudgeCard({ today, checkinDone }: { today: ISODate; checkinDone: boolean }) {
  return <AdaptNudgeView controller={useAdaptNudge(today, checkinDone)} />;
}
