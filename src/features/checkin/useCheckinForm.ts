import { useState } from 'react';

import { computeReadiness, type Readiness } from '@/domain/readiness';
import type { DailyMetrics, HabitId, ISODate } from '@/domain/types';
import { checkinDraftSchema, firstError } from '@/domain/validation';
import { useUpsertCheckin } from '@/data/queries';
import { errorMessage, logger } from '@/lib/logger';
import { haptics } from '@/ui';

import { formToCheckinDraft, missingIllnessAnswer, withUnansweredAsNo, type CheckinFormState } from './checkinForm';

export const MISSING_ILLNESS_ERROR = 'Dinos cómo te encuentras (la primera pregunta).';

export interface CheckinForm {
  state: CheckinFormState;
  set: <K extends keyof CheckinFormState>(key: K, value: CheckinFormState[K]) => void;
  answer: (habit: HabitId, value: boolean) => void;
  save: () => Promise<void>;
  saving: boolean;
  error: string | null;
  /** Readiness of the saved check-in: the form turns into the result. */
  result: Readiness | null;
}

/** State, validation and saving of the check-in, shared by the morning sheet and `/checkin`. */
export function useCheckinForm(initial: CheckinFormState, date: ISODate, metrics: readonly DailyMetrics[]): CheckinForm {
  const [state, setState] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Readiness | null>(null);
  const upsert = useUpsertCheckin();

  const set = <K extends keyof CheckinFormState>(key: K, value: CheckinFormState[K]) => {
    setError(null);
    setState((prev) => ({ ...prev, [key]: value }));
  };
  const answer = (habit: HabitId, value: boolean) => {
    setError(null);
    setState((prev) => ({ ...prev, habits: { ...prev.habits, [habit]: value } }));
  };
  const fail = (message: string) => {
    haptics.warning();
    setError(message);
  };

  const save = async () => {
    const draft = formToCheckinDraft(withUnansweredAsNo(state));
    if (!draft) return fail(missingIllnessAnswer(state) ? MISSING_ILLNESS_ERROR : 'Falta alguna respuesta.');
    const parsed = checkinDraftSchema.safeParse(draft);
    if (!parsed.success) return fail(firstError(parsed) ?? 'Revisa los datos del check-in.');
    setError(null);
    try {
      const saved = await upsert.mutateAsync(draft);
      haptics.success();
      setResult(computeReadiness({ today: date, checkin: saved, metrics: [...metrics] }));
    } catch (e) {
      logger.warn('checkin save failed', e);
      fail(errorMessage(e, 'No se ha podido guardar. Revisa tu conexión.'));
    }
  };

  return { state, set, answer, save, saving: upsert.isPending, error, result };
}
