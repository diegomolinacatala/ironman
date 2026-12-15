/**
 * Motion system, contract v5 (docs/DESIGN.md §4). Still by default: movement only answers a finger.
 *
 * - One curve, `easeOut`, with `withTiming`. No springs, no bounce.
 * - No layout animations (`layout=`, `LinearTransition`) and no directional presets (`FadeInDown`…).
 *   Neighbours of a `Disclosure` move because its height is real layout.
 * - Mounting a screen does not animate. Content that replaces a skeleton cross-fades in place.
 * - Reduce Motion turns everything into an instant change.
 *
 * Tests get plain views from `src/test/reanimatedMock.tsx`.
 */
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

/** Style handle returned by `useAnimatedStyle` (pass it to an `Animated.*` component's style). */
export type MotionStyle = ReturnType<typeof useAnimatedStyle>;

/** The one curve of the interface (fast start, long soft landing). */
export const easeOut = Easing.bezier(0.22, 1, 0.36, 1);

/** Durations in ms (§4). */
export const MS = {
  pressIn: 90,
  pressOut: 160,
  fade: 160,
  foldOpen: 240,
  foldClose: 200,
  segmented: 200,
  sheetIn: 320,
  sheetOut: 240,
} as const;

/** `withTiming` configs, one per kind of movement. */
export const timing = {
  pressIn: { duration: MS.pressIn, easing: easeOut },
  pressOut: { duration: MS.pressOut, easing: easeOut },
  fade: { duration: MS.fade, easing: easeOut },
  foldOpen: { duration: MS.foldOpen, easing: easeOut },
  foldClose: { duration: MS.foldClose, easing: easeOut },
  segmented: { duration: MS.segmented, easing: easeOut },
  sheetIn: { duration: MS.sheetIn, easing: easeOut },
  sheetOut: { duration: MS.sheetOut, easing: easeOut },
} as const;

/** Scale while a hero or a button is held (§4). Rows and text use opacity 0.6 instead. */
export const PRESS_SCALE = { button: 0.98, card: 0.98, chip: 0.98 } as const;
/** Opacity of a pressed text or row. */
export const PRESS_OPACITY = 0.6;

export interface PressMotion {
  /** True while the finger is down (drive colours with it). */
  pressed: boolean;
  /** Animated scale to add to the pressed surface's style (an `Animated.*` component). */
  animatedStyle: MotionStyle;
  onPressIn: () => void;
  onPressOut: () => void;
}

/** Timing scale + pressed state for a tappable surface (90 ms in, 160 ms out). */
export function usePressMotion(scaleTo: number = PRESS_SCALE.button): PressMotion {
  const reduced = useReducedMotion();
  const scale = useSharedValue(1);
  const [pressed, setPressed] = useState(false);
  const animatedStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const onPressIn = useCallback(() => {
    setPressed(true);
    if (!reduced) scale.value = withTiming(scaleTo, timing.pressIn);
  }, [reduced, scale, scaleTo]);
  const onPressOut = useCallback(() => {
    setPressed(false);
    scale.value = reduced ? 1 : withTiming(1, timing.pressOut);
  }, [reduced, scale]);
  return { pressed, animatedStyle, onPressIn, onPressOut };
}

/** Width fraction (0–1) that eases to `value`, for progress bars (animated as scaleX). */
export function useGlidingFraction(value: number): MotionStyle {
  const reduced = useReducedMotion();
  const fraction = useSharedValue(value);
  useEffect(() => {
    fraction.value = reduced ? value : withTiming(value, timing.fade);
  }, [fraction, reduced, value]);
  return useAnimatedStyle(() => ({ transform: [{ scaleX: fraction.value }] }));
}

export interface FadeInViewProps {
  children: ReactNode;
  /** Identity of the content: when it changes, the new content fades in (160 ms) in the same space. */
  swapKey?: string | number;
  /** Also fade on mount, for content that replaces something the athlete just acted on (saving → result). */
  onMount?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * Cross-fade for content replaced in place. Opening a screen never animates (§4): the first render
 * is solid unless `onMount` is set. New content mounts at opacity 0, so it never flashes before fading.
 */
export function FadeInView({ swapKey, onMount = false, ...rest }: FadeInViewProps) {
  const [initialKey] = useState(swapKey);
  const [swapped, setSwapped] = useState(false);
  if (!swapped && swapKey !== initialKey) setSwapped(true);
  return <FadeBody key={swapKey} fade={onMount || swapped} {...rest} />;
}

function FadeBody({ fade, children, style, testID }: { fade: boolean } & Pick<FadeInViewProps, 'children' | 'style' | 'testID'>) {
  const reduced = useReducedMotion();
  const animate = fade && !reduced;
  const opacity = useSharedValue(animate ? 0 : 1);
  useEffect(() => {
    opacity.value = withTiming(1, timing.fade);
  }, [opacity]);
  const animatedStyle = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return (
    <Animated.View testID={testID} style={[style, animatedStyle]}>
      {children}
    </Animated.View>
  );
}
