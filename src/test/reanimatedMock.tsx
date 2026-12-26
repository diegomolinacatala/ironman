/**
 * Global `react-native-reanimated` stand-in for jest (installed by `jest.setup.ts`).
 * The package's own mock loads the native worklets runtime, which crashes under jest-expo,
 * so tests get plain views: entrances render immediately and loops stay still.
 */
import { FlatList, ScrollView, Text, View } from 'react-native';

interface LayoutAnimationMock {
  delay: () => LayoutAnimationMock;
  duration: () => LayoutAnimationMock;
  reduceMotion: () => LayoutAnimationMock;
  withInitialValues: () => LayoutAnimationMock;
}

const layoutAnimation: LayoutAnimationMock = {
  delay: () => layoutAnimation,
  duration: () => layoutAnimation,
  reduceMotion: () => layoutAnimation,
  withInitialValues: () => layoutAnimation,
};

const identity = <T,>(component: T): T => component;

const Animated = { View, Text, ScrollView, FlatList, createAnimatedComponent: identity };

export default Animated;
export const createAnimatedComponent = identity;
export const FadeIn = layoutAnimation;
export const FadeOut = layoutAnimation;
export const ReduceMotion = { System: 'system', Always: 'always', Never: 'never' } as const;

const curve = () => (t: number) => t;
export const Easing = { linear: curve(), ease: curve(), in: curve, out: curve, inOut: curve, bezier: curve, quad: curve() };

export const useReducedMotion = (): boolean => false;

export function useSharedValue<T>(initial: T): { value: T; get: () => T; set: (value: T) => void } {
  const shared = { value: initial, get: () => shared.value, set: (value: T) => void (shared.value = value) };
  return shared;
}

export function useAnimatedStyle<T>(factory: () => T): T {
  return factory();
}

export const withRepeat = <T,>(value: T): T => value;
export const withTiming = <T,>(value: T, _config?: unknown, callback?: (finished?: boolean) => void): T => {
  callback?.(true);
  return value;
};
export const withSpring = <T,>(value: T): T => value;
export const withSequence = <T,>(...values: T[]): T | undefined => values[values.length - 1];
export const withDelay = <T,>(_delay: number, value: T): T => value;
export const cancelAnimation = (): void => undefined;
export const runOnJS = <T extends (...args: never[]) => unknown>(fn: T): T => fn;

export const Extrapolation = { CLAMP: 'clamp', EXTEND: 'extend', IDENTITY: 'identity' } as const;
export const interpolate = (value: number, input: readonly number[], output: readonly number[]): number => {
  const last = input.length - 1;
  if (last < 1) return output[0] ?? 0;
  if (value <= input[0]) return output[0];
  if (value >= input[last]) return output[last];
  for (let i = 1; i <= last; i += 1) {
    if (value <= input[i]) {
      const t = (value - input[i - 1]) / (input[i] - input[i - 1]);
      return output[i - 1] + t * (output[i] - output[i - 1]);
    }
  }
  return output[last];
};
export const useDerivedValue = <T,>(factory: () => T): { value: T } => ({ value: factory() });
export const useAnimatedScrollHandler = (): (() => void) => () => undefined;

export const isSharedValue = (value: unknown): boolean =>
  typeof value === 'object' && value !== null && 'value' in value && 'get' in value;
