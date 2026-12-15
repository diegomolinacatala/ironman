/**
 * Motion system, contract v5 (docs/DESIGN.md §4). Still by default: movement only answers a finger.
 *
 * - One curve, `easeOut`, with `withTiming`. No springs, no bounce.
 * - No layout animations (`layout=`, `LinearTransition`) and no directional presets (`FadeInDown`…).
 *   Only `FadeIn` / `FadeOut`. Neighbours of a `Disclosure` move because its height is real layout.
 * - Mounting a screen does not animate. Content that replaces a skeleton cross-fades in place.
 * - Reduce Motion turns everything into an instant change.
 *
 * Tests get plain views from `src/test/reanimatedMock.tsx`.
 */
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import { View } from 'react-native';
import Animated, {
  Easing,
  FadeIn,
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

/** Cross-fade in (content that replaces a skeleton or a spinner in the same space): `FadeIn` 160 ms. */
export function FadeInView({ children, style, testID }: { children: ReactNode; style?: StyleProp<ViewStyle>; testID?: string }) {
  const reduced = useReducedMotion();
  return (
    <Animated.View testID={testID} entering={reduced ? undefined : FadeIn.duration(MS.fade)} style={style}>
      {children}
    </Animated.View>
  );
}

export interface AppearProps {
  children: ReactNode;
  /** Ignored: nothing staggers any more. */
  index?: number;
  /** Ignored. */
  delay?: number;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/** Retired entrance: renders its children in a plain `View` so old screens keep compiling. */
export function Appear({ children, style, testID }: AppearProps) {
  return (
    <View testID={testID} style={style}>
      {children}
    </View>
  );
}
