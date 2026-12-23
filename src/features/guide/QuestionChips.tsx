import { useProfile } from '@/data/queries';
import { applyAnswer, startContext } from '@/features/context/interviewModel';
import { useContextSave } from '@/features/context/useContextSave';
import { AnswerChips, SaveFailed } from '@/features/weekQuestions/QuestionCard';
import { Chip, Text } from '@/ui';

import type { GuideStep } from './useGuide';

/** The answers of a question about the athlete: one tap saves it in «Sobre ti» and the question is gone. */
export function QuestionChips({ step }: { step: Extract<GuideStep, { kind: 'question' }> }) {
  const profile = useProfile();
  const { save, saving, error } = useContextSave();
  const answer = async (choice: string) => {
    const context = startContext(profile.data?.athleteContext);
    if (await save(applyAnswer(context, step.question.id, { choice }), context)) step.answered();
  };
  return (
    <>
      <AnswerChips>
        {step.question.options.map((o) => (
          // Never on a profile still refreshing: an answer stores the whole context.
          <Chip key={o.value} label={o.label} disabled={saving || profile.isFetching} onPress={() => void answer(o.value)} />
        ))}
      </AnswerChips>
      {error ? (
        <SaveFailed />
      ) : (
        <Text variant="caption" color="textMuted">
          Se guarda en Tú › Sobre ti
        </Text>
      )}
    </>
  );
}
