/**
 * Whoever has just signed up starts with the basics in sight, and the rest of the app opens by phases. It only hides
 * ways in: nothing is locked (links, the coach and Tú › Guía reach everything) and «Ver todo», in Tú, opens it at once.
 */
import { useProfile } from '@/data/queries';
import type { AppPurpose, ISODate } from '@/domain/types';
import { useToday } from '@/lib/useToday';

import { dayOf, isActive, lessonsDone, type GuideState } from './guideModel';
import { useGuideState } from './guideStore';
import { PHASES, phaseOrder, type Phase } from './lessons';

/** Lessons tried that open the next phase without waiting for tomorrow. */
const PER_PHASE = 3;

/** The phases in sight: one more every day, or sooner with use. Without a guide, or once it is over, all of them. */
export function openPhases(state: GuideState | null | undefined, purpose: AppPurpose | null, today: ISODate): readonly Phase[] {
  if (!state || state.all || !isActive(state, today)) return PHASES;
  const first = purpose === 'friends' ? 2 : 1;
  return phaseOrder(purpose).slice(0, first + Math.max(dayOf(state, today), Math.floor(lessonsDone(state) / PER_PHASE)));
}

/** Whether the things of `phase` are already in sight. */
export function useInSight(): (phase: Phase) => boolean {
  const state = useGuideState();
  const purpose = useProfile().data?.athleteContext?.purpose ?? null;
  const open = openPhases(state, purpose, useToday());
  return (phase) => open.includes(phase);
}

/** Signed up here less than five days ago: too soon for empty charts and for what depends on having used the app. */
export function useNewcomer(): boolean {
  const state = useGuideState();
  const today = useToday();
  return Boolean(state && isActive(state, today));
}
