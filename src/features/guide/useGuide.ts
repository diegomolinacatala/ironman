import { router, useGlobalSearchParams, usePathname } from 'expo-router';
import { useEffect, useMemo } from 'react';
import { Platform } from 'react-native';

import { useFriends, useIntegrations, useProfile, useWorkouts } from '@/data/queries';
import { addDays, startOfWeek } from '@/domain/dates';
import { garminStatusOf, isGarminLinked } from '@/domain/garminSync';
import type { ISODate } from '@/domain/types';
import { nextOneTap, startContext, type ChoiceQuestion } from '@/features/context/interviewModel';
import { isCorosDirectConnected } from '@/features/settings/corosDirectModel';
import { useTrainingCalendar } from '@/integrations/calendar/trainingCalendar';
import { useHealthIntegration, useNotificationPermission } from '@/integrations/hooks';
import { useEntry } from '@/lib/entry';

import { close, learn, offer, questionOf, questionStep, stepsInOrder } from './guideModel';
import { updateGuide, useGuideState } from './guideStore';
import { allPast, lessonAt, lessonById, openLessons, type GuideFacts, type Lesson } from './lessons';

/** What the athlete has already done, from the data the app has anyway. Null while it loads. */
export function useGuideFacts(today: ISODate): GuideFacts | null {
  const profile = useProfile().data;
  const week = startOfWeek(today);
  const workouts = useWorkouts({ from: week, to: addDays(week, 6) }).data;
  const integrations = useIntegrations().data;
  const friends = useFriends().data;
  const health = useHealthIntegration();
  const calendar = useTrainingCalendar();
  const notifications = useNotificationPermission();
  return useMemo(() => {
    if (!profile || !workouts || !integrations || !friends || !health.loaded) return null;
    const planned = workouts
      .filter((w) => w.status === 'planned' && w.sport !== 'rest' && w.date >= today)
      .sort((a, b) => a.date.localeCompare(b.date) || (a.startTime ?? '').localeCompare(b.startTime ?? ''));
    return {
      purpose: profile.athleteContext?.purpose ?? null,
      nextWorkoutId: planned[0]?.id ?? null,
      trainsToday: planned[0]?.date === today,
      hasCompleted: workouts.some((w) => w.status === 'completed'),
      watchOn: health.enabled || isGarminLinked(garminStatusOf(integrations)) || isCorosDirectConnected(integrations),
      calendarOn: calendar.enabled,
      alertsOn: notifications.status === 'granted',
      native: Platform.OS !== 'web',
      friends: friends.filter((f) => f.status === 'accepted').length,
    };
  }, [profile, workouts, integrations, friends, health.loaded, health.enabled, calendar.enabled, notifications.status, today]);
}

export type GuideStep = { key: string; close: () => void } & (
  | { kind: 'lesson'; lesson: Lesson; open: () => void }
  | { kind: 'question'; question: ChoiceQuestion; answered: () => void }
);

/** Entry in which something was already offered: the next thing waits for another one (Hoy is mounted twice at launch). */
let offeredIn = 0;

/**
 * What the guide has to say now on Hoy: one lesson or one question about the athlete, or nothing. `quiet`: something
 * else is asking (an invitation, a proposal, «Sobre ti»), and it always goes first.
 */
export function useGuide(today: ISODate, quiet: boolean): GuideStep | null {
  const state = useGuideState();
  const profileQuery = useProfile();
  const facts = useGuideFacts(today);
  const entry = useEntry();
  const profile = profileQuery.data;
  const closed = state?.past.flatMap((id) => questionOf(id) ?? []);
  const question = profile ? nextOneTap(startContext(profile.athleteContext), profile.sports, closed) : null;
  const steps = useMemo(
    () => (state && facts ? stepsInOrder(state, openLessons(facts, state.past).map((l) => l.id), question?.id ?? null, today) : null),
    [state, facts, question?.id, today],
  );
  const ready = !quiet && facts !== null && steps !== null && !profileQuery.isFetching;

  useEffect(() => {
    if (!ready || offeredIn === entry) return;
    offeredIn = entry;
    updateGuide((s) => offer(s, steps, today, allPast(facts, s.past)));
  }, [ready, steps, facts, today, entry]);

  const id = !quiet && state?.current && steps?.includes(state.current.id) ? state.current.id : null;
  if (!id || !facts) return null;
  const dismiss = () => updateGuide((s) => close(s, today));
  if (question && id === questionStep(question.id)) {
    return { key: id, kind: 'question', question, close: dismiss, answered: () => updateGuide((s) => learn(s, id)) };
  }
  const lesson = questionOf(id) ? null : lessonById(id);
  if (!lesson) return null;
  return {
    key: id,
    kind: 'lesson',
    lesson,
    close: dismiss,
    open: () => {
      updateGuide((s) => learn(s, lesson.id));
      router.push(lesson.href(facts));
    },
  };
}

/** Learning by doing: opening the screen of a lesson, by any way, teaches it. Lives in `AppEffects`: a covered screen is frozen. */
export function useGuideVisits(): void {
  const pathname = usePathname();
  const { view } = useGlobalSearchParams<{ view?: string }>();
  const state = useGuideState();
  const lesson = lessonAt(view ? `${pathname}?view=${view}` : pathname);
  useEffect(() => {
    if (state && lesson) updateGuide((s) => learn(s, lesson.id));
  }, [state, lesson]);
}
