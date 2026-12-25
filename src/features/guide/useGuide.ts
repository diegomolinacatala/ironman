import { router, useGlobalSearchParams, usePathname } from 'expo-router';
import { useEffect, useMemo } from 'react';

import { useAuth } from '@/data/context';
import { useFriends, useIntegrations, useProfile, useRaces, useWorkouts } from '@/data/queries';
import { addDays, diffDays, startOfWeek } from '@/domain/dates';
import { garminStatusOf, isGarminLinked } from '@/domain/garminSync';
import type { ISODate } from '@/domain/types';
import { aiConsentState } from '@/features/coach/aiConsent';
import { nextOneTap, nextQuestion, startContext, type ChoiceQuestion } from '@/features/context/interviewModel';
import { isCorosDirectConnected } from '@/features/settings/corosDirectModel';
import { isTabPath } from '@/features/social/notificationModel';
import { useHealthIntegration } from '@/integrations/hooks';
import { useEntry } from '@/lib/entry';

import { GUIDE_DAYS, LAST_STEP, close, dayOf, isActive, learn, offer, pastQuestions, questionStep, settle, upToDate } from './guideModel';
import { updateGuide, useGuideState } from './guideStore';
import { lessonAt, lessonById, openLessons, type GuideFacts, type Lesson } from './lessons';
import { openPhases } from './stage';

/** A list that could not be read counts as empty: the guide never waits for it. */
const listOf = <T>(query: { data: T[] | undefined; isError: boolean }): T[] | undefined => query.data ?? (query.isError ? NOTHING : undefined);
const NOTHING: never[] = [];

/** What the athlete has already done, from the data the app has anyway. Null while it loads. */
export function useGuideFacts(today: ISODate): GuideFacts | null {
  const since = useGuideState()?.startedOn ?? null;
  const { mode } = useAuth();
  const profile = useProfile().data;
  const week = startOfWeek(today);
  // From the sign-up: what was trained on a Saturday still counts on Monday.
  const from = since && since < week && diffDays(today, since) < GUIDE_DAYS ? since : week;
  const workouts = listOf(useWorkouts({ from, to: addDays(week, 6) }));
  const races = listOf(useRaces());
  const integrations = listOf(useIntegrations());
  const friends = listOf(useFriends());
  const health = useHealthIntegration();
  return useMemo(() => {
    if (!profile || !workouts || !races || !integrations || !friends || !health.loaded) return null;
    const planned = workouts
      .filter((w) => w.status === 'planned' && w.sport !== 'rest')
      .sort((a, b) => a.date.localeCompare(b.date) || (a.startTime ?? '').localeCompare(b.startTime ?? ''));
    return {
      purpose: profile.athleteContext?.purpose ?? null,
      nextWorkoutId: planned.find((w) => w.date >= today)?.id ?? null,
      dueWorkoutId: planned.filter((w) => w.date <= today).at(-1)?.id ?? null,
      hasCompleted: workouts.some((w) => w.status === 'completed' && (since === null || w.date >= since)),
      hasRace: races.some((r) => r.date >= today),
      watchOn: health.enabled || isGarminLinked(garminStatusOf(integrations)) || isCorosDirectConnected(integrations),
      friends: friends.filter((f) => f.status === 'accepted').length,
      aiReady: aiConsentState(mode, profile) !== 'needed',
    };
  }, [mode, profile, workouts, races, integrations, friends, health.loaded, health.enabled, today, since]);
}

export type GuideStep = { key: string; close: () => void } & (
  | { kind: 'lesson'; lesson: Lesson; /** The first thing ever said. */ first: boolean; open: () => void }
  | { kind: 'question'; question: ChoiceQuestion; answered: () => void }
);

/** From Hoy: a tab is switched to, never stacked on top (docs/DESIGN.md §8). */
export function openHref(href: string): void {
  if (isTabPath(href)) router.navigate(href);
  else router.push(href);
}

/** Entry in which something was already offered: the next thing waits for another one (Hoy is mounted twice at launch). */
let offeredIn = 0;

/**
 * What the guide has to say now on Hoy: one lesson or one question about the athlete, or nothing. `quiet`: something
 * else is pending (an invitation, a proposal), and it always goes first.
 */
export function useGuide(today: ISODate, quiet: boolean): GuideStep | null {
  const state = useGuideState();
  const profileQuery = useProfile();
  const facts = useGuideFacts(today);
  const entry = useEntry();
  const profile = profileQuery.data;
  // Only with Hoy in front: offered under another screen it would be spent without being seen.
  const onHoy = usePathname() === '/today';
  const active = useMemo(() => (state && isActive(state, today) ? upToDate(state, today) : null), [state, today]);
  const last = active !== null && dayOf(active, today) === GUIDE_DAYS - 1;
  const context = startContext(profile?.athleteContext);
  // The required questions have their own screen every time the app is entered: meanwhile nothing else is asked.
  const question =
    active && profile && !last && !nextQuestion(context, profile.sports, true) ? nextOneTap(context, profile.sports, pastQuestions(active)) : null;
  const lessons = useMemo(() => {
    if (!active || !facts) return null;
    return last ? [LAST_STEP] : openLessons(facts, active, openPhases(active, today)).map((l) => l.id);
  }, [active, facts, last, today]);
  const ready = onHoy && !quiet && lessons !== null && !profileQuery.isFetching;
  // Signing up twice without leaving the app: the second guide does not wait either.
  const untouched = active?.offered.count === 0;
  const questionId = question?.id ?? null;

  useEffect(() => {
    if (!ready || (offeredIn === entry && !untouched)) return;
    offeredIn = entry;
    updateGuide((s) => offer(s, { lessons, question: questionId }, today));
  }, [ready, untouched, lessons, questionId, today, entry]);

  // Kept, because the facts only look a few days back: marked once, «Marca un entreno» is learnt for good.
  const trained = state !== null && state !== undefined && facts?.hasCompleted === true;
  useEffect(() => {
    if (trained) updateGuide((s) => learn(s, 'done'));
  }, [trained]);

  const id = active?.current?.id ?? null;
  if (quiet || !id || !facts || !lessons) return null;
  const dismiss = () => updateGuide((s) => close(s, today));
  if (question && id === questionStep(question.id)) {
    return { key: id, kind: 'question', question, close: dismiss, answered: () => updateGuide((s) => learn(s, id)) };
  }
  const lesson = lessons.includes(id) ? lessonById(id) : null;
  if (!lesson) return null;
  return {
    key: id,
    kind: 'lesson',
    lesson,
    // A session already done that day is learnt by itself, before the coach has said a word.
    first: active?.past.every((p) => p.id === 'done') === true,
    close: dismiss,
    open: () => {
      // What has a fact of its own («Hecho») is learnt by doing it, not by going to see it.
      updateGuide((s) => (lesson.done ? settle(s, id, false) : learn(s, id)));
      if (lesson.href) openHref(lesson.href(facts));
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
