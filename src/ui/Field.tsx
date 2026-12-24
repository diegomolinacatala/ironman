import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View, type TextInputProps } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';

import { haptics } from './haptics';
import { Icon } from './Icon';
import { timing } from './motion';
import { Text } from './Text';
import { readableTextOn } from './color';
import { complianceColor, continuous, fonts, radius, space, useTheme } from './theme';

const SEGMENT_PAD = 3;
const CHECK_SIZE = 18;

/** Sentence-case label above a form control (not an uppercase overline). */
function FieldLabel({ children }: { children: string }) {
  return (
    <Text variant="caption" color="textMuted" style={styles.label}>
      {children}
    </Text>
  );
}

export interface TextFieldProps extends Omit<TextInputProps, 'style'> {
  label?: string;
  hint?: string;
  error?: string | null;
  /** What was typed is right: a green check inside the field, while typing (rule 4, §10). */
  valid?: boolean;
}

export function TextField({ label, hint, error, valid = false, multiline, onFocus, onBlur, accessibilityLabel, ...rest }: TextFieldProps) {
  const { colors } = useTheme();
  const [focused, setFocused] = useState(false);
  const isValid = valid && !error;
  return (
    <View style={styles.field}>
      {label ? <FieldLabel>{label}</FieldLabel> : null}
      <View>
        <TextInput
          placeholderTextColor={colors.textFaint}
          selectionColor={colors.accentInk}
          {...rest}
          multiline={multiline}
          accessibilityLabel={accessibilityLabel ?? label}
          accessibilityHint={rest.accessibilityHint ?? (error || hint || undefined)}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          style={[
            styles.input,
            multiline && styles.multiline,
            isValid && styles.withCheck,
            {
              color: colors.text,
              backgroundColor: colors.surface,
              borderColor: error ? colors.danger : focused ? colors.accentInk : colors.borderStrong,
            },
          ]}
        />
        {isValid ? (
          <View style={styles.check} pointerEvents="none" accessible accessibilityLabel="Correcto">
            <Icon name="checkCircle" size={CHECK_SIZE} color={colors.success} />
          </View>
        ) : null}
      </View>
      {error ? (
        <Text variant="caption" color="danger" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : hint ? (
        <Text variant="caption" color="textMuted">
          {hint}
        </Text>
      ) : null}
    </View>
  );
}

export interface SegmentedProps<T extends string> {
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  accessibilityLabel?: string;
  /** `glass`: on a coloured header. */
  tone?: 'plain' | 'glass';
}

export function Segmented<T extends string>({ options, value, onChange, accessibilityLabel, tone = 'plain' }: SegmentedProps<T>) {
  const { colors, isDark } = useTheme();
  const reduced = useReducedMotion();
  const count = Math.max(1, options.length);
  const index = Math.max(0, options.findIndex((option) => option.value === value));
  const [width, setWidth] = useState(0);
  const slot = useSharedValue(index);
  const track = useSharedValue(0);
  useEffect(() => {
    slot.value = reduced ? index : withTiming(index, timing.segmented);
  }, [index, reduced, slot]);
  useEffect(() => {
    track.value = width / count;
  }, [width, count, track]);
  const isGlass = tone === 'glass';
  const thumbColor = isDark ? (isGlass ? colors.glassPressed : colors.borderStrong) : colors.surface;
  const thumb = useAnimatedStyle(() => ({ width: track.value, transform: [{ translateX: slot.value * track.value }] }));
  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel={accessibilityLabel}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width - SEGMENT_PAD * 2)}
      style={[styles.segmented, { backgroundColor: isGlass ? colors.glass : colors.surfaceAlt }]}>
      {width > 0 ? <Animated.View pointerEvents="none" style={[styles.thumb, { backgroundColor: thumbColor }, thumb]} /> : null}
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="tab"
            accessibilityLabel={option.label}
            accessibilityState={{ selected }}
            hitSlop={{ top: 5, bottom: 5 }}
            onPress={() => {
              haptics.tap();
              onChange(option.value);
            }}
            style={styles.segment}>
            <Text
              variant="caption"
              color={selected || isGlass ? 'text' : 'textMuted'}
              style={[styles.segmentLabel, selected && styles.segmentSelected]}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export interface StepperProps {
  value: number;
  onChange: (value: number) => void;
  step?: number;
  min?: number;
  max?: number;
  /** Formats the displayed value, e.g. minutes → "1h 15'". */
  format?: (value: number) => string;
  label?: string;
}

export function Stepper({ value, onChange, step = 5, min = 0, max = 1000, format, label }: StepperProps) {
  const { colors } = useTheme();
  const set = (next: number) => {
    const clamped = Math.min(max, Math.max(min, next));
    if (clamped !== value) {
      haptics.tap();
      onChange(clamped);
    }
  };
  return (
    <View style={styles.field}>
      {label ? <FieldLabel>{label}</FieldLabel> : null}
      <View style={[styles.stepper, { backgroundColor: colors.surface, borderColor: colors.borderStrong }]}>
        <Pressable accessibilityLabel={label ? `Restar: ${label}` : 'Restar'} accessibilityRole="button" onPress={() => set(value - step)} hitSlop={4} style={styles.stepBtn}>
          <Icon name="chevronLeft" size={18} color={colors.text} />
        </Pressable>
        <Text variant="metricSmall" accessibilityLiveRegion="polite">
          {format ? format(value) : String(value)}
        </Text>
        <Pressable accessibilityLabel={label ? `Sumar: ${label}` : 'Sumar'} accessibilityRole="button" onPress={() => set(value + step)} hitSlop={4} style={styles.stepBtn}>
          <Icon name="chevronRight" size={18} color={colors.text} />
        </Pressable>
      </View>
    </View>
  );
}

export interface ScorePickerProps {
  label: string;
  value: number | null;
  onChange: (value: 1 | 2 | 3 | 4 | 5) => void;
  /** Labels for 1 and 5, e.g. ["Fatal", "Genial"]. */
  ends: [string, string];
  /** When true, 5 is bad (fatigue, stress) and colours invert. */
  inverted?: boolean;
}

export function ScorePicker({ label, value, onChange, ends, inverted = false }: ScorePickerProps) {
  const { colors } = useTheme();
  // Bad → good: red, orange, amber, green, green (status colours; the number is the label).
  const scale = [colors.danger, complianceColor.off, complianceColor.partial, colors.success, colors.success];
  return (
    <View style={styles.field}>
      <FieldLabel>{label}</FieldLabel>
      <View style={styles.scoreRow} accessibilityRole="radiogroup" accessibilityLabel={label}>
        {([1, 2, 3, 4, 5] as const).map((n) => {
          const selected = value === n;
          const tone = scale[inverted ? 5 - n : n - 1];
          return (
            <Pressable
              key={n}
              accessibilityRole="radio"
              accessibilityLabel={`${label}: ${n} de 5`}
              accessibilityState={{ selected, checked: selected }}
              onPress={() => {
                haptics.tap();
                onChange(n);
              }}
              style={[
                styles.score,
                { borderColor: selected ? tone : colors.border, backgroundColor: selected ? tone : colors.surface },
              ]}>
              <Text variant="metricSmall" style={{ color: selected ? readableTextOn(tone) : colors.text }}>
                {n}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <View style={styles.scoreEnds}>
        <Text variant="caption" color="textMuted">
          {ends[0]}
        </Text>
        <Text variant="caption" color="textMuted">
          {ends[1]}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: space.xs + 2 },
  label: { fontFamily: fonts.bodySemibold },
  input: {
    minHeight: 48,
    borderRadius: radius.md,
    borderWidth: 1,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    fontFamily: fonts.body,
    fontSize: 16,
  },
  withCheck: { paddingRight: space.md * 2 + CHECK_SIZE },
  check: { position: 'absolute', right: space.md, top: 0, height: 48, justifyContent: 'center' },
  multiline: { minHeight: 96, textAlignVertical: 'top', paddingTop: space.md },
  segmented: { flexDirection: 'row', borderRadius: radius.md, ...continuous, padding: SEGMENT_PAD },
  thumb: { position: 'absolute', top: SEGMENT_PAD, bottom: SEGMENT_PAD, left: SEGMENT_PAD, borderRadius: radius.md - 2, ...continuous },
  segment: {
    flex: 1,
    minHeight: 44,
    paddingHorizontal: space.xs,
    paddingVertical: space.xs,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentSelected: { fontFamily: fonts.bodySemibold },
  segmentLabel: { textAlign: 'center' },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderRadius: radius.md,
    height: 52,
    paddingHorizontal: space.sm,
  },
  stepBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  scoreRow: { flexDirection: 'row', gap: space.sm },
  score: { flex: 1, height: 48, borderRadius: radius.md, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  scoreEnds: { flexDirection: 'row', justifyContent: 'space-between' },
});
