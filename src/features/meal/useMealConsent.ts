/** Asks once for the AI permission before a meal photo leaves the phone. */
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import type { AiConsentSheetProps } from '@/features/coach/AiConsentSheet';
import { useAiConsent } from '@/features/coach/useAiConsent';

export interface ConsentAnswer {
  onYes: () => void;
  onNo: () => void;
}

export interface MealConsent {
  /** `force`: the server refused for lack of permission, so ask even if the phone thinks it is given. */
  ask: (answer: ConsentAnswer, force?: boolean) => void;
  sheet: AiConsentSheetProps;
}

export function useMealConsent(): MealConsent {
  const consent = useAiConsent();
  const [answer, setAnswer] = useState<ConsentAnswer | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Reading the privacy page is not an answer: the question is there again on the way back.
  const [reading, setReading] = useState(false);
  useFocusEffect(useCallback(() => setReading(false), []));

  const finish = (run?: () => void) => {
    setAnswer(null);
    setError(null);
    run?.();
  };

  return {
    ask: (next, force = false) => {
      // Not known yet (no connection at start): the server has the last word.
      if (!force && (!consent.ready || consent.state !== 'needed')) next.onYes();
      else setAnswer(next);
    },
    sheet: {
      visible: answer !== null && !reading,
      saving: consent.saving,
      error,
      onAccept: () =>
        void consent.grant().then((failure) => {
          if (failure) setError(failure);
          else finish(answer?.onYes);
        }),
      // While the yes is being saved, closing must not turn it into a no as well.
      onDecline: () => (consent.saving ? undefined : finish(answer?.onNo)),
      onClose: () => (consent.saving ? undefined : finish(answer?.onNo)),
      onMore: () => {
        setReading(true);
        router.push('/privacy');
      },
    },
  };
}
