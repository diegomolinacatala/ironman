/**
 * Whoever has just signed up starts with the basics in sight, and the rest of the app opens by phases. It only hides
 * ways in: nothing is locked (links, the coach and Tú › Guía reach everything) and «Ver todo», in Tú, opens it at once.
 */
import type { ISODate } from '@/domain/types';
import { useToday } from '@/lib/useToday';

import { dayOf, isNew, lessonsDone, type GuideState } from './guideModel';
import { useGuideState } from './guideStore';
import type { Phase } from './lessons';

/** What comes into sight, in order. What is done with friends has its own tab, there from the first day. */
export const OPENINGS = ['basics', 'fit', 'more'] as const satisfies readonly Phase[];
export type Opening = (typeof OPENINGS)[number];

/** Lessons tried that open the next phase without waiting for tomorrow. */
const PER_PHASE = 3;

/** How many phases are in sight: one more every day, or sooner with use. Without a guide, or five days later, all of them. */
export function openCount(state: GuideState | null | undefined, today: ISODate): number {
  if (!state || state.all || !isNew(state, today)) return OPENINGS.length;
  return Math.min(OPENINGS.length, 1 + Math.max(dayOf(state, today), Math.floor(lessonsDone(state) / PER_PHASE)));
}

export function openPhases(state: GuideState | null | undefined, today: ISODate): readonly Phase[] {
  return ['others', ...OPENINGS.slice(0, openCount(state, today))];
}

/** Whether the things of `phase` are already in sight. */
export function useInSight(): (phase: Phase) => boolean {
  const open = openPhases(useGuideState(), useToday());
  return (phase) => open.includes(phase);
}

/** Signed up here less than five days ago: too soon for empty charts and for what depends on having used the app. */
export function useNewcomer(): boolean {
  const state = useGuideState();
  const today = useToday();
  return Boolean(state && isNew(state, today));
}
