/**
 * The only Reanimated code of the voice coach and the meal flow (kept in one module so tests can
 * swap it for plain views). Timing only, never springs; Reduce Motion skips every animation.
 */
import { useEffect, type ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  FadeIn as FadeInPreset,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { useTheme } from '@/ui';
import { MS } from '@/ui/motion';

/** Plain 160 ms fade-in (no rise, no stagger). `still`: already there when the screen opened, so it does not fade. */
export function FadeIn({ children, style, still = false }: { children: ReactNode; style?: StyleProp<ViewStyle>; still?: boolean }) {
  const reduced = useReducedMotion();
  const entering = reduced || still ? undefined : FadeInPreset.duration(MS.fade);
  return (
    <Animated.View entering={entering} style={style}>
      {children}
    </Animated.View>
  );
}

const DOT_MS = 420;

function Dot({ index, still }: { index: number; still: boolean }) {
  const { colors } = useTheme();
  const opacity = useSharedValue(still ? 0.6 : 0.25);
  useEffect(() => {
    if (still) return undefined;
    const fade = { duration: DOT_MS, easing: Easing.inOut(Easing.quad) };
    opacity.set(
      withDelay(index * 160, withRepeat(withSequence(withTiming(1, fade), withTiming(0.25, fade)), -1, false)),
    );
    return () => cancelAnimation(opacity);
  }, [still, index, opacity]);
  const animated = useAnimatedStyle(() => ({ opacity: opacity.get() }));
  return <Animated.View style={[styles.dot, { backgroundColor: colors.textMuted }, animated]} />;
}

/** Three dots that fade in turn: the coach is answering. */
export function ThinkingDots() {
  const reduced = useReducedMotion();
  return (
    <View style={styles.dots}>
      {[0, 1, 2].map((i) => (
        <Dot key={i} index={i} still={reduced} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  dots: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 24 },
  dot: { width: 8, height: 8, borderRadius: 4 },
});
