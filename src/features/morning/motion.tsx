/**
 * Motion of the morning ritual (docs/DESIGN.md §4): nothing slides or rises. Saving swaps the
 * content in place with one 160 ms fade. Kept as one module so tests get plain views.
 */
import type { ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { FadeIn, useReducedMotion } from 'react-native-reanimated';

import { MS } from '@/ui/motion';

export type Direction = 'forward' | 'back';

/** A question card. No transition (the ritual is one screen); kept for the old stepper. */
export function StepMotion({ children, style }: { direction?: Direction; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={style}>{children}</View>;
}

/** A block of the day's result. Appears with its screen, no delay. */
export function RevealBlock({ children, style }: { delay?: number; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={style}>{children}</View>;
}

/** Cross-fade for content replaced in place (the report's progress line → its headline). */
export function FadeSwap({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const reduced = useReducedMotion();
  return (
    <Animated.View entering={reduced ? undefined : FadeIn.duration(MS.fade)} style={style}>
      {children}
    </Animated.View>
  );
}

/** No count-up any more (§4): returns the target at once. Signature kept for the old reveal. */
export function useCountUp(target: number | null, _ms = 0, _delay = 0): number | null {
  return target;
}
