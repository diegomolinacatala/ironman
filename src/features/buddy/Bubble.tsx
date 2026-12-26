import { useEffect, type ReactNode } from 'react';
import { AccessibilityInfo, StyleSheet, View } from 'react-native';

import { FadeInView, radius, space, useTheme } from '@/ui';

import { BUDDY_MARGIN, BUDDY_SIZE, bubbleDrop, type BuddyBounds, type BuddyPlace } from './buddyModel';

const TAIL = 12;
/** The tail points at the middle of the figure. */
const TAIL_OFFSET = (BUDDY_SIZE - TAIL) / 2;
const MAX_WIDTH = 360;

/** What appears by itself, after the tabs, where nobody would look for it. */
export function useAnnounce(says: string): void {
  useEffect(() => {
    AccessibilityInfo.announceForAccessibility?.(says);
  }, [says]);
}

export interface BubbleProps {
  place: BuddyPlace;
  bounds: BuddyBounds;
  testID: string;
  children: ReactNode;
}

/** It hangs from the figure (moves with it) and opens towards the free side of the screen. */
export function Bubble({ place, bounds, testID, children }: BubbleProps) {
  const { colors } = useTheme();
  const right = place.side === 'right';
  const low = place.y > 0.5;
  const drop = low ? bubbleDrop(place, bounds) : 0;
  const width = Math.min(bounds.width - BUDDY_SIZE - 3 * BUDDY_MARGIN, MAX_WIDTH);
  // The coach speaks on a surface, as in the chat (ink is what the athlete says).
  const skin = { backgroundColor: colors.surface, borderColor: colors.borderStrong };
  return (
    <FadeInView
      onMount
      testID={testID}
      style={[styles.bubble, right ? styles.onLeft : styles.onRight, low ? { bottom: -drop } : styles.growDown, skin, { width }]}>
      <View style={[styles.tail, right ? styles.tailRight : styles.tailLeft, low ? { bottom: drop + TAIL_OFFSET } : styles.tailHigh, skin]} />
      {children}
    </FadeInView>
  );
}

const styles = StyleSheet.create({
  bubble: {
    position: 'absolute',
    borderRadius: radius.lg,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    padding: space.md,
    paddingLeft: space.lg,
    gap: space.sm,
  },
  onLeft: { right: BUDDY_SIZE + BUDDY_MARGIN },
  onRight: { left: BUDDY_SIZE + BUDDY_MARGIN },
  growDown: { top: 0 },
  // A square on its corner over the edge: only the two sides that look out keep their hairline.
  tail: { position: 'absolute', width: TAIL, height: TAIL, transform: [{ rotate: '45deg' }] },
  tailRight: { right: -TAIL / 2, borderTopWidth: StyleSheet.hairlineWidth, borderRightWidth: StyleSheet.hairlineWidth },
  tailLeft: { left: -TAIL / 2, borderBottomWidth: StyleSheet.hairlineWidth, borderLeftWidth: StyleSheet.hairlineWidth },
  tailHigh: { top: TAIL_OFFSET },
});
