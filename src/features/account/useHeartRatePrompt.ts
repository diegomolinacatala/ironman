import { router, usePathname } from 'expo-router';
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { useProfile } from '@/data/queries';
import { weekdayOf } from '@/domain/dates';
import type { ISODate } from '@/domain/types';
import { nextQuestion, startContext } from '@/features/context/interviewModel';
import { isTabPath } from '@/features/social/notificationModel';
import { usePendingFlags } from '@/features/today/pendingFlags';
import { claimEntry, useEntry } from '@/lib/entry';

export const HEART_RATE_ROUTE = '/heart-rate';
const HOME_PATH = '/today';
/** After everything else that opens by itself (the mental preparation, 2200 ms, is the last one). */
const OPEN_DELAY_MS = 2400;
/** Right after signing up there have been enough questions. */
const SIGN_UP_MS = 10 * 60_000;

/** Another screen, or a sheet of Hoy, has been open since the app was entered. In memory: a new launch starts clean. */
let taken = false;

/**
 * Asks once whether friends may see the heart rate. Only a yes shares it (the server's rule), so waiting is safe:
 * it opens on an entry when Hoy has been alone, with «Sobre ti» answered and never on a Monday (the ranking's day).
 * `ready`: the check-in is known (the morning ritual goes first). `busy`: a sheet of Hoy is open.
 * shortcut: the city picker's own sheet is not seen, report it here if someone with two cities is interrupted.
 */
export function useHeartRatePrompt({ today, ready, busy }: { today: ISODate; ready: boolean; busy: boolean }): void {
  const { data: profile, isSuccess, isFetching } = useProfile();
  const flags = usePendingFlags();
  const pathname = usePathname();
  const entry = useEntry();
  const { id, onboardedAt, visibility, shareHeartRate, athleteContext, sports } = profile ?? {};
  const unanswered = Boolean(onboardedAt) && visibility === 'full' && shareHeartRate === undefined && nextQuestion(startContext(athleteContext), sports ?? [], true) === null;
  const due =
    unanswered && isSuccess && !isFetching && ready && flags !== null && !flags.heartAsked?.includes(id ?? '') && weekdayOf(today) !== 0 && pathname === HOME_PATH;

  useEffect(() => {
    // The app starts at «/» before Hoy.
    if (busy || (pathname !== '/' && !isTabPath(pathname))) taken = true;
  }, [busy, pathname, entry]);

  useEffect(() => {
    if (!due || !onboardedAt) return undefined;
    const timer = setTimeout(() => {
      // Hoy may be mounted twice: the first one opens it.
      // One thing per entry (`lib/entry`): whatever opened first keeps it.
      if (taken || Date.now() - Date.parse(onboardedAt) < SIGN_UP_MS || !claimEntry()) return;
      taken = true;
      router.push(HEART_RATE_ROUTE);
    }, OPEN_DELAY_MS);
    return () => clearTimeout(timer);
  }, [due, entry, onboardedAt]);

  useEffect(() => {
    let left = false;
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background') left = true;
      if (state !== 'active' || !left) return;
      left = false;
      taken = false;
    });
    return () => sub.remove();
  }, []);
}
