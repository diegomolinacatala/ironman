/**
 * Motion of the morning ritual (one module so tests get plain views). Questions slide in from
 * the side they come from with a soft spring and leave faster than they enter; the day reveals
 * block by block. Everything is static with "Reduce Motion".
 */
import { useEffect, useState, type ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Animated, {
  FadeIn,
  FadeInDown,
  FadeInLeft,
  FadeInRight,
  FadeOutLeft,
  FadeOutRight,
  useReducedMotion,
} from 'react-native-reanimated';

import { duration } from '@/ui';
import { spring } from '@/ui/motion';

export type Direction = 'forward' | 'back';

/** A question card: enters from the right going forward (from the left going back). */
export function StepMotion({ direction, children, style }: { direction: Direction; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const reduced = useReducedMotion();
  const forward = direction === 'forward';
  const entering = reduced
    ? undefined
    : (forward ? FadeInRight : FadeInLeft).delay(60).springify().damping(spring.smooth.damping).stiffness(spring.smooth.stiffness);
  const exiting = reduced ? undefined : (forward ? FadeOutLeft : FadeOutRight).duration(duration.fast);
  return (
    // The leaving card is laid over the stage (absolute) so the new one takes its place without a jump.
    <Animated.View entering={entering} exiting={exiting} style={style}>
      {children}
    </Animated.View>
  );
}

/** A block of "Preparando tu día": rises in after `delay` ms. */
export function RevealBlock({ delay, children, style }: { delay: number; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const reduced = useReducedMotion();
  const entering = reduced ? undefined : FadeInDown.delay(delay).springify().damping(spring.gentle.damping).stiffness(spring.gentle.stiffness);
  return (
    <Animated.View entering={entering} style={style}>
      {children}
    </Animated.View>
  );
}

/** Cross-fade for content replaced in place (the report's progress line → its headline). */
export function FadeSwap({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const reduced = useReducedMotion();
  return (
    <Animated.View entering={reduced ? undefined : FadeIn.duration(duration.normal)} style={style}>
      {children}
    </Animated.View>
  );
}

const FRAME_MS = 16;

/**
 * Counts from 0 to `target` over `ms` (ease-out), after `delay`. Drives the readiness ring and
 * its number together. Returns the target at once with "Reduce Motion" or when it is null.
 */
export function useCountUp(target: number | null, ms = 900, delay = 0): number | null {
  const reduced = useReducedMotion();
  const [value, setValue] = useState<number | null>(reduced || target === null ? target : 0);

  useEffect(() => {
    if (reduced || target === null) {
      setValue(target);
      return undefined;
    }
    let frame: ReturnType<typeof setTimeout> | null = null;
    const startAt = Date.now() + delay;
    const tick = () => {
      const t = Math.min(1, Math.max(0, (Date.now() - startAt) / ms));
      const eased = 1 - (1 - t) ** 3;
      setValue(target * eased);
      if (t < 1) frame = setTimeout(tick, FRAME_MS);
    };
    frame = setTimeout(tick, Math.max(0, delay));
    return () => {
      if (frame) clearTimeout(frame);
    };
  }, [target, ms, delay, reduced]);

  return value;
}
