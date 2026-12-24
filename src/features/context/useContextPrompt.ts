import { usePathname } from 'expo-router';

import { useProfile } from '@/data/queries';
import { postponeEntryPrompt, useEntryPrompt } from '@/features/accessory/useEntryPrompt';
import { isTabPath } from '@/features/social/notificationModel';

import { nextQuestion, startContext } from './interviewModel';

export const CONTEXT_PROMPT_ROUTE = '/about-you';
/** After a notification that launched the app (600 ms) and before the morning ritual (900 ms). */
const OPEN_DELAY_MS = 750;

/** «Ahora no»: nothing more until the app is entered again. */
export function postponeContext(): void {
  postponeEntryPrompt(CONTEXT_PROMPT_ROUTE);
}

/**
 * While «Sobre ti» has a required question unanswered, opens it full screen every time the app is entered (launch, or
 * back from the background). Only over a tab: a widget or notification that opened another screen wins.
 */
export function useContextPrompt(): void {
  const { data: profile, isSuccess, isFetching } = useProfile();
  const pathname = usePathname();
  const unanswered = Boolean(profile?.onboardedAt) && nextQuestion(startContext(profile?.athleteContext), profile?.sports ?? [], true) !== null;
  // Never on a profile still refreshing: each answer stores the whole context and would undo what another device saved.
  const due = unanswered && isSuccess && !isFetching && isTabPath(pathname);
  useEntryPrompt(CONTEXT_PROMPT_ROUTE, CONTEXT_PROMPT_ROUTE, due, OPEN_DELAY_MS);
}
