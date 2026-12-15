import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';

import { haptics } from './haptics';
import { PRESS_SCALE, usePressMotion } from './motion';
import { continuous, radius, space, useTheme, type ThemeColors } from './theme';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export type CardVariant = 'flat' | 'raised' | 'tinted' | 'inverse';

export interface CardProps {
  children: ReactNode;
  onPress?: () => void;
  onLongPress?: () => void;
  /**
   * 'flat' and 'raised' = `surface` (no border, no shadow: §3). 'tinted' = custom bg (pass `tint`).
   * 'inverse' = high-emphasis inverse panel (rare).
   */
  variant?: CardVariant;
  tint?: string;
  /** Ignored: coloured side stripes are banned (§2). Accepted so old screens compile. */
  rail?: string;
  padding?: keyof typeof space | 0;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}

function cardSurface(variant: CardVariant, colors: ThemeColors, tint?: string): ViewStyle {
  switch (variant) {
    case 'tinted':
      return { backgroundColor: tint ?? colors.surfaceAlt };
    case 'inverse':
      return { backgroundColor: colors.inverseBg };
    case 'raised':
    case 'flat':
      return { backgroundColor: colors.surface };
  }
}

/** `surface` on `bg`, radius 16, no border, no shadow. Pressable cards scale to 0.98. */
export function Card({
  children,
  onPress,
  onLongPress,
  variant = 'flat',
  tint,
  padding = 'lg',
  style,
  accessibilityLabel,
}: CardProps) {
  const { colors } = useTheme();
  const press = usePressMotion(PRESS_SCALE.card);
  const base: ViewStyle = { ...cardSurface(variant, colors, tint), padding: padding === 0 ? 0 : space[padding] };

  if (!onPress && !onLongPress) {
    return <View style={[styles.card, base, style]}>{children}</View>;
  }
  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPressIn={press.onPressIn}
      onPressOut={press.onPressOut}
      onPress={
        onPress
          ? () => {
              haptics.tap();
              onPress();
            }
          : undefined
      }
      onLongPress={
        onLongPress
          ? () => {
              haptics.impact();
              onLongPress();
            }
          : undefined
      }
      style={[styles.card, base, press.animatedStyle, style]}>
      {children}
    </AnimatedPressable>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.lg, ...continuous, overflow: 'hidden' },
});
