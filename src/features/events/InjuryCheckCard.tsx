import { useState } from 'react';

import { useUpdateLifeEvent } from '@/data/queries';
import { formatDayLabel } from '@/domain/dates';
import { INJURY_EXTENSIONS, injuryAnswerPatch, type InjuryAnswer } from '@/domain/injuryCheck';
import type { ISODate, LifeEvent } from '@/domain/types';
import { setPendingFlags, usePendingFlags } from '@/features/today/pendingFlags';
import { AnswerChips, QuestionCard, type QuestionLink } from '@/features/weekQuestions/QuestionCard';
import { notify } from '@/features/workouts/confirm';
import { errorMessage, logger } from '@/lib/logger';
import { Chip, haptics } from '@/ui';

import { useReplanForEvent } from './useReplanForEvent';

const EXTENSION_LABEL: Record<(typeof INJURY_EXTENSIONS)[number], string> = { 3: '3 días más', 7: '1 semana más', 14: '2 semanas más' };

/**
 * «¿Sigues con la lesión?»: every few days while an injury lasts (`domain/injuryCheck.ts`). The
 * answer moves its end date and the week is re-arranged around it as a proposal to review.
 */
export function InjuryCheckCard({ event, today, link }: { event: LifeEvent; today: ISODate; link?: QuestionLink | null }) {
  const update = useUpdateLifeEvent();
  const replan = useReplanForEvent(event, 'push');
  const asked = usePendingFlags()?.injuryAsked ?? {};
  const [busy, setBusy] = useState(false);

  const answer = async (choice: InjuryAnswer) => {
    haptics.tap();
    setBusy(true);
    try {
      const updated = await update.mutateAsync({ id: event.id, patch: injuryAnswerPatch(event, today, choice) });
      setPendingFlags({ injuryAsked: { ...asked, [event.id]: today } });
      const message = await replan.run(updated);
      if (message) notify(choice === 'recovered' ? 'Lesión cerrada' : 'Lesión actualizada', message);
    } catch (e) {
      logger.warn('injury follow-up failed', e);
      notify('No se ha podido guardar', errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const disabled = busy || !replan.ready;
  return (
    <QuestionCard
      testID="pending-injury"
      title="¿Sigues con la lesión?"
      detail={`${event.title} · hasta ${formatDayLabel(event.endDate, today).toLowerCase()}`}
      link={link}>
      <AnswerChips>
        <Chip label="Ya estoy bien" disabled={disabled} onPress={() => void answer('recovered')} />
        {INJURY_EXTENSIONS.map((days) => (
          <Chip key={days} label={EXTENSION_LABEL[days]} disabled={disabled} onPress={() => void answer(days)} />
        ))}
      </AnswerChips>
    </QuestionCard>
  );
}
