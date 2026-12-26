/**
 * Invisible component mounted once in the root layout. When the user is signed
 * in and onboarded (native only):
 * - registers the APNs device push token (once per signed-in account),
 * - routes notification taps to `data.url` (also on cold start),
 * - on mount / foreground (throttled 10 min): Apple Salud + calendar syncs,
 *   only for what THIS account enabled on this device,
 * - on mount / foreground: Garmin sync when its last sync is older than an hour
 *   (server-side, so also on web), only when the athlete's watch is Garmin (or not chosen),
 * - keeps local notifications, widgets (incl. today's briefing headline) and the
 *   "RoadTo" device calendar in sync with the plan,
 * - wake mode of "Tu informe de hoy" with Apple Salud: watches last night's sleep (also in
 *   the background) to notify at wake-up + delay (`useWakeBriefing`).
 * - reads the meal photos that wait for the AI and saves each meal (`useMealQueue`, any platform),
 * - stores the nota of each session done (`useScoreSync`, any platform),
 * - notes on the device which screens whoever has just signed up has opened (`useGuideVisits`, any platform),
 * - with a city set, checks the weather (weekly and each morning) and leaves a
 *   proposal to review when an outdoor session falls in the rain (any platform).
 * Widget deep links (roadtoironman://workout/<id>, roadtoironman://today) are handled by
 * Expo Router itself. Whenever there is no session (sign-out, deletion, revoked
 * session at launch) it clears local notifications and widgets.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Platform } from 'react-native';

import { useAuth, useRepository } from '@/data/context';
import { useAnswerRaceNotice, useBriefing, useFriends, useJointSessions, useProfile, useRaces, useWorkouts } from '@/data/queries';
import { maxDate, minDate, todayISO } from '@/domain/dates';
import type { DateRange, ISODate } from '@/domain/types';
import { useGuideState } from '@/features/guide/guideStore';
import { useGuideVisits } from '@/features/guide/useGuide';
import { useMindsetRaces } from '@/features/races/useMindset';
import { useBedtimeReminder } from '@/features/stress/useBedtimeReminder';
import { useComebackNotice, useWeekPush } from '@/features/today/useWeekProgress';
import { useCityWeather } from '@/features/weather/useCityWeather';
import { useWeatherChecks } from '@/features/weather/useWeatherChecks';
import { logger } from '@/lib/logger';

import { defaultBusyRange } from './calendar';
import { trainingCalendarWindow } from './calendar/trainingEvents';
import { removeLegacyDeviceKeys } from './deviceState';
import { isCorosWatch, useCorosForegroundSync } from './effects/useCorosSync';
import { useForegroundSync } from './effects/useForegroundSync';
import { isGarminWatch, useGarminForegroundSync } from './effects/useGarminSync';
import { useMealQueue } from './effects/useMealQueue';
import { useNotificationRouting } from './effects/useNotificationRouting';
import { usePlanMirrors } from './effects/usePlanMirrors';
import { usePushRegistration } from './effects/usePushRegistration';
import { useScoreSync } from './effects/useScoreSync';
import { useSignedOutCleanup } from './effects/useSignedOutCleanup';
import { useTimezoneSync } from './effects/useTimezoneSync';
import { useWakeBriefing } from './effects/useWakeBriefing';

const isNative = Platform.OS === 'ios' || Platform.OS === 'android';

/** Workouts every mirror needs: this + next week (widgets, notifications) ∪ [today − 1, today + 21] (calendar). */
function mirrorRange(today: ISODate): DateRange {
  const busy = defaultBusyRange(today);
  const calendar = trainingCalendarWindow(today);
  return { from: minDate(busy.from, calendar.from), to: maxDate(busy.to, calendar.to) };
}

export function AppEffects(): null {
  const repo = useRepository();
  const { session, isLoading, mode } = useAuth();
  const userId = session?.userId ?? null;
  const profile = useProfile().data ?? null;
  const signedInAndOnboarded = Boolean(userId && profile?.onboardedAt);
  const ready = isNative && signedInAndOnboarded;

  const [today, setToday] = useState(() => todayISO());
  const [tick, setTick] = useState(0);
  const range = useMemo(() => defaultBusyRange(today), [today]);
  const workoutRange = useMemo(() => mirrorRange(today), [today]);
  const workouts = useWorkouts(workoutRange).data;
  const races = useRaces().data;
  const jointSessions = useJointSessions(range).data;
  const friends = useFriends().data;
  const briefingData = useBriefing(today).data ?? null;
  const briefingDate = briefingData?.date ?? null;
  const briefingHeadline = briefingData?.headline ?? null;
  const briefing = useMemo(
    () => (briefingDate && briefingHeadline ? { date: briefingDate, headline: briefingHeadline } : null),
    [briefingDate, briefingHeadline],
  );

  const onActive = useCallback(() => {
    setToday(todayISO());
    setTick((t) => t + 1);
  }, []);

  // Device-wide opt-ins from before per-account storage cannot be attributed to anyone.
  useEffect(() => {
    void removeLegacyDeviceKeys();
  }, []);

  // Whoever signed up on this device was offered the alerts there, and the guide offers them again: iOS never asks out of the blue.
  const guide = useGuideState();
  usePushRegistration(ready, userId, repo, guide === undefined ? null : guide === null);
  const answerRace = useAnswerRaceNotice().mutate;
  useNotificationRouting(ready, (id, yes) => answerRace({ id, yes }, { onError: (error) => logger.warn('answer race notice failed', error) }));
  useForegroundSync(ready, repo, userId, onActive);
  useGarminForegroundSync(signedInAndOnboarded && isGarminWatch(profile), repo, userId);
  useCorosForegroundSync(signedInAndOnboarded && isCorosWatch(profile), repo, userId);
  // Wake mode needs the server (push + one briefing a day); demo keeps the fixed-time one.
  const serverWake = mode !== 'demo';
  // Stress costing sleep today: «Hoy toca acostarse antes» before the usual bedtime.
  const bedtime = useBedtimeReminder(today);
  // With friends, Monday morning brings last week's ranking.
  const league = (friends ?? []).some((f) => f.status === 'accepted');
  // The evening before an important race: the five minutes of mental preparation.
  const mindset = useMindsetRaces();
  // A week away gets one notice, never with an injury or an illness.
  const comeback = useComebackNotice(today);
  const weekPush = useWeekPush(today);
  usePlanMirrors(ready, { workouts, races, jointSessions, profile, briefing, userId, today, tick, serverWake, bedtime, league, mindset, comeback, weekPush });
  useWakeBriefing(ready, repo, userId, profile?.notificationPrefs ?? null);
  // Meal photos waiting for the AI (any platform).
  useMealQueue(signedInAndOnboarded ? userId : null);
  useSignedOutCleanup(isLoading, userId);
  useTimezoneSync(signedInAndOnboarded, profile);
  // The guide of whoever has just signed up: opening a screen teaches it (any platform).
  useGuideVisits();
  // The nota of each session done, stored for the feed and the weekly league (any platform).
  useScoreSync(signedInAndOnboarded, today);
  // The weather follows the athlete's city, with nothing to switch on.
  useCityWeather(signedInAndOnboarded, profile, tick);
  // Weekly (Monday / Sunday evening) and morning weather checks: a proposal to review, never applied.
  useWeatherChecks(signedInAndOnboarded, userId, profile, tick);

  return null;
}
