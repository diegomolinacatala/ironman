import { router, usePathname } from 'expo-router';
import { useEffect } from 'react';

import { useProfile } from '@/data/queries';
import { isTabPath } from '@/features/social/notificationModel';
import { claimEntry, useEntry } from '@/lib/entry';

import { nextQuestion, startContext } from './interviewModel';

export const CONTEXT_PROMPT_ROUTE = '/about-you';
/** After a notification that launched the app (600 ms) and before the morning ritual (900 ms). */
const OPEN_DELAY_MS = 750;

/**
 * While «Sobre ti» has a required question unanswered, opens it full screen every time the app is entered (launch, or
 * back from the background). Only over a tab: a widget or notification that opened another screen wins. True while it
 * has something to ask, or does not know yet: the entry is its own and nothing else opens by itself.
 */
export function useContextPrompt(): boolean {
  const { data: profile, isSuccess, isFetching } = useProfile();
  const pathname = usePathname();
  const entry = useEntry();
  const unanswered = Boolean(profile?.onboardedAt) && nextQuestion(startContext(profile?.athleteContext), profile?.sports ?? [], true) !== null;
  // Never on a profile still refreshing: each answer stores the whole context and would undo what another device saved.
  const due = unanswered && isSuccess && !isFetching && isTabPath(pathname);

  useEffect(() => {
    if (!due) return undefined;
    // «Ahora no» lasts until the next entry. Hoy is mounted twice when the app starts at «/»: the first one opens it.
    const timer = setTimeout(() => {
      if (claimEntry()) router.push(CONTEXT_PROMPT_ROUTE);
    }, OPEN_DELAY_MS);
    return () => clearTimeout(timer);
  }, [due, entry]);

  return unanswered || !profile;
}
