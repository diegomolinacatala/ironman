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
   * 'flat' = surface + hairline border (default), 'raised' = surface + soft shadow (light mode
   * only; dark keeps the hairline), 'tinted' = custom bg (pass `tint`, e.g. `accentSoft`),
   * 'inverse' = high-emphasis inverse panel (rare).
   */
  variant?: CardVariant;
  tint?: string;
  /** Coloured left rail (e.g. sport colour). */
  rail?: string;
  padding?: keyof typeof space | 0;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}

const RAIL_WIDTH = 4;

function cardSurface(variant: CardVariant, colors: ThemeColors, isDark: boolean, tint?: string): ViewStyle {
  switch (variant) {
    case 'tinted':
      return { backgroundColor: tint ?? colors.surfaceAlt, borderColor: 'transparent' };
    case 'inverse':
      return { backgroundColor: colors.inverseBg, borderColor: 'transparent' };
    case 'raised':
      return isDark
        ? { backgroundColor: colors.surface, borderColor: colors.border }
        : {
            backgroundColor: colors.surface,
            borderColor: 'transparent',
            shadowColor: colors.shadow,
            shadowOpacity: 1,
            shadowRadius: 16,
            shadowOffset: { width: 0, height: 4 },
            elevation: 2,
          };
    case 'flat':
      return { backgroundColor: colors.surface, borderColor: colors.border };
  }
}

export function Card({
  children,
  onPress,
  onLongPress,
  variant = 'flat',
  tint,
  rail,
  padding = 'lg',
  style,
  accessibilityLabel,
}: CardProps) {
  const { colors, isDark } = useTheme();
  const press = usePressMotion(PRESS_SCALE.card);
  const inner = padding === 0 ? 0 : space[padding];
  // Raised cards must not clip (iOS would clip the shadow); their rail gets its own corners.
  const clips = !(variant === 'raised' && !isDark);
  const base: ViewStyle = {
    ...cardSurface(variant, colors, isDark, tint),
    padding: inner,
    paddingLeft: rail ? inner + RAIL_WIDTH : undefined,
    overflow: clips ? 'hidden' : 'visible',
  };
  const content = (
    <>
      {rail ? <View style={[styles.rail, !clips && styles.railRounded, { backgroundColor: rail }]} /> : null}
      {children}
    </>
  );

  if (!onPress && !onLongPress) {
    return <View style={[styles.card, base, style]}>{content}</View>;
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
      style={[styles.card, base, press.pressed && styles.pressed, press.animatedStyle, style]}>
      {content}
    </AnimatedPressable>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: radius.lg,
    ...continuous,
    borderWidth: StyleSheet.hairlineWidth,
  },
  // Opacity only (the spring scale comes from usePressMotion): no layout shift while pressed.
  pressed: { opacity: 0.92 },
  rail: { position: 'absolute', left: 0, top: 0, bottom: 0, width: RAIL_WIDTH },
  railRounded: { borderTopLeftRadius: radius.lg, borderBottomLeftRadius: radius.lg },
});
