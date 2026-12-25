import { router, usePathname } from 'expo-router';
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { useProfile } from '@/data/queries';
import { isTabPath } from '@/features/social/notificationModel';

import { nextQuestion, startContext } from './interviewModel';

export const CONTEXT_PROMPT_ROUTE = '/about-you';
/** After a notification that launched the app (600 ms) and before the morning ritual (900 ms). */
const OPEN_DELAY_MS = 750;

/** Asked or put off since the app was last entered. In memory on purpose: a new launch asks again. */
let postponed = false;

/** «Ahora no»: nothing more until the app is entered again. */
export function postponeContext(): void {
  postponed = true;
}

/**
 * While «Sobre ti» has a required question unanswered, opens it full screen every time the app is entered (launch, or
 * back from the background). Only over a tab: a widget or notification that opened another screen wins.
 */
export function useContextPrompt(): void {
  const { data: profile, isSuccess, isFetching } = useProfile();
  const pathname = usePathname();
  const [entry, setEntry] = useState(0);
  const unanswered = Boolean(profile?.onboardedAt) && nextQuestion(startContext(profile?.athleteContext), profile?.sports ?? [], true) !== null;
  // Never on a profile still refreshing: each answer stores the whole context and would undo what another device saved.
  const due = unanswered && isSuccess && !isFetching && isTabPath(pathname);

  useEffect(() => {
    if (!due || postponed) return undefined;
    const timer = setTimeout(() => {
      // Hoy is mounted twice when the app starts at «/» (anchor + redirect): the first one opens it.
      if (postponed) return;
      postponeContext();
      router.push(CONTEXT_PROMPT_ROUTE);
    }, OPEN_DELAY_MS);
    return () => clearTimeout(timer);
  }, [due, entry]);

  useEffect(() => {
    let left = false;
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background') left = true;
      if (state !== 'active' || !left) return;
      left = false;
      postponed = false;
      setEntry((n) => n + 1);
    });
    return () => sub.remove();
  }, []);
}
