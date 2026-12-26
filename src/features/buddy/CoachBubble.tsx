import { useFlag } from '@/features/guide/quiet';
import { useGuide } from '@/features/guide/useGuide';
import { useToday } from '@/lib/useToday';

import { Bubble } from './Bubble';
import type { BuddyBounds, BuddyPlace } from './buddyModel';
import { CoachSays } from './CoachSays';

/**
 * What the coach says next to its figure on Hoy to whoever has just arrived: one function to try or one question that
 * one tap answers.
 */
export function CoachBubble({ place, bounds }: { place: BuddyPlace; bounds: BuddyBounds }) {
  const step = useGuide(useToday(), useFlag('quiet'));
  if (!step) return null;
  return (
    <Bubble key={step.key} place={place} bounds={bounds} testID="coach-bubble">
      <CoachSays step={step} />
    </Bubble>
  );
}
