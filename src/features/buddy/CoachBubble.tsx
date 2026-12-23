import { useEffect } from 'react';
import { AccessibilityInfo, StyleSheet, View } from 'react-native';

import { QuestionChips } from '@/features/guide/QuestionChips';
import { INTRODUCTION } from '@/features/guide/lessons';
import { useQuiet } from '@/features/guide/quiet';
import { useGuide } from '@/features/guide/useGuide';
import { useToday } from '@/lib/useToday';
import { Button, FadeInView, IconButton, Text, radius, space, useTheme } from '@/ui';

import { BUDDY_MARGIN, BUDDY_SIZE, bubbleDrop, type BuddyBounds, type BuddyPlace } from './buddyModel';

const TAIL = 12;
/** The tail points at the middle of the figure. */
const TAIL_OFFSET = (BUDDY_SIZE - TAIL) / 2;
const MAX_WIDTH = 360;

/**
 * What the coach says next to its figure on Hoy to whoever has just arrived: one function to try or one question that
 * one tap answers. It hangs from the figure (moves with it) and opens towards the free side of the screen.
 */
export function CoachBubble({ place, bounds }: { place: BuddyPlace; bounds: BuddyBounds }) {
  const { colors } = useTheme();
  const step = useGuide(useToday(), useQuiet());
  const says = step ? (step.kind === 'question' ? step.question.prompt : `${step.first ? `${INTRODUCTION} ` : ''}${step.lesson.tip}`) : null;
  // It comes after the tabs for VoiceOver, where nobody would look for it.
  useEffect(() => {
    if (says) AccessibilityInfo.announceForAccessibility?.(says);
  }, [says]);
  if (!step) return null;
  const right = place.side === 'right';
  const low = place.y > 0.5;
  const drop = low ? bubbleDrop(place, bounds) : 0;
  const width = Math.min(bounds.width - BUDDY_SIZE - 3 * BUDDY_MARGIN, MAX_WIDTH);
  // The coach speaks on a surface, as in the chat (ink is what the athlete says).
  const skin = { backgroundColor: colors.surface, borderColor: colors.borderStrong };
  return (
    <FadeInView
      key={step.key}
      onMount
      testID="coach-bubble"
      style={[styles.bubble, right ? styles.onLeft : styles.onRight, low ? { bottom: -drop } : styles.growDown, skin, { width }]}>
      <View style={[styles.tail, right ? styles.tailRight : styles.tailLeft, low ? { bottom: drop + TAIL_OFFSET } : styles.tailHigh, skin]} />
      <View style={styles.head}>
        <Text variant="callout" style={styles.text}>
          {says}
        </Text>
        <IconButton icon="close" size={32} onPress={step.close} accessibilityLabel="Ahora no" />
      </View>
      {step.kind === 'question' ? (
        <QuestionChips step={step} />
      ) : (
        <View style={styles.action}>
          <Button label={step.lesson.action} size="sm" onPress={step.open} />
        </View>
      )}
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
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  text: { flex: 1, paddingTop: space.xs },
  action: { alignSelf: 'flex-start' },
});
