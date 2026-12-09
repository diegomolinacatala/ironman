/**
 * Motion system (Apple / Linear feel, 2026-12-09). One place for how things move, so every
 * screen shares the same rhythm:
 *
 * - **Springs, not curves.** UI reacts with critically-damped springs (no bounce on chrome),
 *   like UIKit's default `UISpringTimingParameters`. Exits are faster than entrances.
 * - **Press = scale.** Tappable surfaces shrink a little while held and spring back on release
 *   (transform only: never shifts layout). Colour changes with it.
 * - **Layout glides.** When a block appears, grows or goes away, its siblings slide to their
 *   new place (`layoutGlide`) instead of jumping; content that appears rises in softly.
 * - **Reduce Motion** turns every movement into an instant change (or a plain fade).
 *
 * Tests get plain views from `src/test/reanimatedMock.tsx`.
 */
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Animated, {
  FadeIn,
  FadeInDown,
  FadeOut,
  LinearTransition,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

/** Style handle returned by `useAnimatedStyle` (pass it to an `Animated.*` component's style). */
export type MotionStyle = ReturnType<typeof useAnimatedStyle>;

/** Spring presets (damping / stiffness / mass), from quick feedback to calm reveals. */
export const spring = {
  /** Press feedback and toggles: quick, no overshoot. */
  press: { damping: 26, stiffness: 520, mass: 0.6 },
  /** Release after a press: a touch softer so the surface "settles". */
  release: { damping: 18, stiffness: 340, mass: 0.7 },
  /** Cards, folds, sheets content: the default UI spring. */
  smooth: { damping: 24, stiffness: 220, mass: 1 },
  /** Reveals and hero numbers: slower and calm. */
  gentle: { damping: 22, stiffness: 140, mass: 1 },
} as const;

/** Scale while a surface is held. Cards shrink less than buttons (they are bigger). */
export const PRESS_SCALE = { button: 0.97, card: 0.985, chip: 0.95 } as const;

/** Stagger between items that appear together (Material/HIG: 30–50 ms), capped so lists never feel slow. */
export const STAGGER_MS = 40;
const MAX_STAGGER_STEPS = 6;

/** Siblings slide to their new place when a block appears, grows or leaves. */
export const layoutGlide = LinearTransition.springify().damping(spring.smooth.damping).stiffness(spring.smooth.stiffness);

export interface PressMotion {
  /** True while the finger is down (drive colours with it). */
  pressed: boolean;
  /** Animated scale to add to the pressed surface's style (an `Animated.*` component). */
  animatedStyle: MotionStyle;
  onPressIn: () => void;
  onPressOut: () => void;
}

/** Spring scale + pressed state for a tappable surface. */
export function usePressMotion(scaleTo: number = PRESS_SCALE.button): PressMotion {
  const reduced = useReducedMotion();
  const scale = useSharedValue(1);
  const [pressed, setPressed] = useState(false);
  const animatedStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const onPressIn = useCallback(() => {
    setPressed(true);
    if (!reduced) scale.value = withSpring(scaleTo, spring.press);
  }, [reduced, scale, scaleTo]);
  const onPressOut = useCallback(() => {
    setPressed(false);
    scale.value = reduced ? 1 : withSpring(1, spring.release);
  }, [reduced, scale]);
  return { pressed, animatedStyle, onPressIn, onPressOut };
}

/** Rotation (degrees) that springs to `open ? to : 0`, e.g. a disclosure chevron. */
export function useSpringRotation(open: boolean, to = 180): MotionStyle {
  const reduced = useReducedMotion();
  const target = open ? to : 0;
  const angle = useSharedValue(target);
  useEffect(() => {
    angle.value = reduced ? target : withSpring(target, spring.smooth);
  }, [angle, reduced, target]);
  return useAnimatedStyle(() => ({ transform: [{ rotate: `${angle.value}deg` }] }));
}

/** Width fraction (0–1) that glides to `value`, for progress bars (animated as scaleX). */
export function useGlidingFraction(value: number): MotionStyle {
  const reduced = useReducedMotion();
  const fraction = useSharedValue(value);
  useEffect(() => {
    fraction.value = reduced ? value : withTiming(value, { duration: 320 });
  }, [fraction, reduced, value]);
  return useAnimatedStyle(() => ({ transform: [{ scaleX: fraction.value }] }));
}

export interface AppearProps {
  children: ReactNode;
  /** Position in a group appearing together (staggered by `STAGGER_MS`). */
  index?: number;
  /** Extra delay before the first item (ms). */
  delay?: number;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/** Content that rises in softly when it mounts (and fades out when it leaves). */
export function Appear({ children, index = 0, delay = 0, style, testID }: AppearProps) {
  const reduced = useReducedMotion();
  const wait = delay + Math.min(index, MAX_STAGGER_STEPS) * STAGGER_MS;
  const entering = reduced ? undefined : FadeInDown.delay(wait).springify().damping(spring.smooth.damping).stiffness(spring.smooth.stiffness);
  const exiting = reduced ? undefined : FadeOut.duration(140);
  return (
    <Animated.View testID={testID} entering={entering} exiting={exiting} layout={reduced ? undefined : layoutGlide} style={style}>
      {children}
    </Animated.View>
  );
}

/** Plain cross-fade in (content replaced in place, a spinner swapped for a result…). */
export function FadeInView({ children, style, delay = 0 }: { children: ReactNode; style?: StyleProp<ViewStyle>; delay?: number }) {
  const reduced = useReducedMotion();
  return (
    <Animated.View entering={reduced ? undefined : FadeIn.delay(delay).duration(220)} exiting={reduced ? undefined : FadeOut.duration(120)} style={style}>
      {children}
    </Animated.View>
  );
}

/** A view whose position and size glide when its content or its siblings change. */
export function Glide({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const reduced = useReducedMotion();
  return (
    <Animated.View layout={reduced ? undefined : layoutGlide} style={style}>
      {children}
    </Animated.View>
  );
}
