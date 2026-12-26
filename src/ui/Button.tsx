import { ActivityIndicator, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';

import { haptics } from './haptics';
import { Icon, type IconName } from './Icon';
import { PRESS_OPACITY, PRESS_SCALE, usePressMotion } from './motion';
import { Text } from './Text';
import { continuous, fonts, iconSize, radius, space, useTheme, type ThemeColors } from './theme';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'inverse';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: IconName;
  iconRight?: IconName;
  loading?: boolean;
  disabled?: boolean;
  fullWidth?: boolean;
  style?: StyleProp<ViewStyle>;
  /** When the label alone does not say which one («Hacer foto», six times). */
  accessibilityLabel?: string;
  accessibilityHint?: string;
}

/** Minimum touch target (Apple HIG). */
const MIN_TARGET = 44;
const HEIGHT: Record<ButtonSize, number> = { sm: 36, md: 48, lg: 52 };
const PADDING_X: Record<ButtonSize, number> = { sm: space.md, md: space.lg, lg: space.xl };

interface ButtonPalette {
  bg: string;
  pressed: string;
  fg: string;
}

/**
 * One primary (ink fill) per screen; `secondary` is `surfaceAlt` without border, `ghost` a text link
 * in `accentInk` (pressed = opacity 0.6), `danger` a destructive secondary, `inverse` rare emphasis.
 */
export function buttonPalette(variant: ButtonVariant, colors: ThemeColors): ButtonPalette {
  switch (variant) {
    case 'primary':
      return { bg: colors.accent, pressed: colors.accentPressed, fg: colors.onAccent };
    case 'secondary':
      return { bg: colors.surfaceAlt, pressed: colors.surfacePressed, fg: colors.text };
    case 'ghost':
      return { bg: 'transparent', pressed: 'transparent', fg: colors.accentInk };
    case 'danger':
      return { bg: colors.surfaceAlt, pressed: colors.surfacePressed, fg: colors.danger };
    case 'inverse':
      return { bg: colors.inverseBg, pressed: colors.inverseBg, fg: colors.inverseText };
  }
}

export function Button({
  label,
  onPress,
  variant = 'primary',
  size = 'md',
  icon,
  iconRight,
  loading = false,
  disabled = false,
  fullWidth = false,
  style,
  accessibilityLabel = label,
  accessibilityHint,
}: ButtonProps) {
  const { colors } = useTheme();
  const palette = buttonPalette(variant, colors);
  const isDisabled = disabled || loading;
  const glyph = size === 'sm' ? iconSize.sm : 18;
  const slop = Math.max(0, (MIN_TARGET - HEIGHT[size]) / 2);
  const press = usePressMotion(PRESS_SCALE.button);
  const pressed = press.pressed && !isDisabled;

  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      disabled={isDisabled}
      hitSlop={slop > 0 ? slop : undefined}
      onPressIn={press.onPressIn}
      onPressOut={press.onPressOut}
      onPress={() => {
        haptics.tap();
        onPress();
      }}
      style={[
        styles.base,
        {
          minHeight: HEIGHT[size],
          paddingHorizontal: PADDING_X[size],
          backgroundColor: pressed ? palette.pressed : palette.bg,
          // Press feedback never shifts layout: colour + a timed scale (transform only).
          opacity: isDisabled ? 0.45 : pressed && (variant === 'inverse' || variant === 'ghost') ? PRESS_OPACITY : 1,
        },
        press.animatedStyle,
        fullWidth && styles.fullWidth,
        style,
      ]}>
      {loading ? (
        <ActivityIndicator color={palette.fg} />
      ) : (
        <View style={styles.row}>
          {icon ? <Icon name={icon} size={glyph} color={palette.fg} /> : null}
          <Text
            variant={size === 'sm' ? 'caption' : 'bodyStrong'}
            style={[styles.label, { color: palette.fg }, size === 'sm' && styles.smallLabel]}>
            {label}
          </Text>
          {iconRight ? <Icon name={iconRight} size={glyph} color={palette.fg} /> : null}
        </View>
      )}
    </AnimatedPressable>
  );
}

export interface IconButtonProps {
  icon: IconName;
  onPress: () => void;
  accessibilityLabel: string;
  variant?: 'plain' | 'filled' | 'accent';
  size?: number;
  disabled?: boolean;
}

function iconButtonColors(variant: NonNullable<IconButtonProps['variant']>, colors: ThemeColors) {
  if (variant === 'accent') return { bg: colors.accent, pressed: colors.accentPressed, fg: colors.onAccent };
  if (variant === 'filled') return { bg: colors.surfaceAlt, pressed: colors.surfacePressed, fg: colors.text };
  return { bg: 'transparent', pressed: colors.surfacePressed, fg: colors.text };
}

/** Round icon-only button; the hit area always reaches 44×44 pt. */
export function IconButton({ icon, onPress, accessibilityLabel, variant = 'plain', size = 40, disabled }: IconButtonProps) {
  const { colors } = useTheme();
  const tone = iconButtonColors(variant, colors);
  const slop = Math.max(4, (MIN_TARGET - size) / 2);
  const press = usePressMotion(PRESS_SCALE.chip);
  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: Boolean(disabled) }}
      disabled={disabled}
      hitSlop={slop}
      onPressIn={press.onPressIn}
      onPressOut={press.onPressOut}
      onPress={() => {
        haptics.tap();
        onPress();
      }}
      style={[
        styles.iconButton,
        {
          width: size,
          height: size,
          backgroundColor: press.pressed && !disabled ? tone.pressed : tone.bg,
          opacity: disabled ? 0.4 : 1,
        },
        press.animatedStyle,
      ]}>
      <Icon name={icon} size={Math.round(size * 0.45)} color={tone.fg} />
    </AnimatedPressable>
  );
}

const styles = StyleSheet.create({
  base: {
    maxWidth: '100%',
    flexShrink: 1,
    paddingVertical: space.xs,
    borderRadius: radius.md,
    ...continuous,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fullWidth: { alignSelf: 'stretch' },
  row: { maxWidth: '100%', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm },
  label: { flexShrink: 1, textAlign: 'center' },
  smallLabel: { fontFamily: fonts.bodySemibold, fontSize: 14 },
  iconButton: { borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
});
