/** Buttons of the guided session, in its own colours: those of `src/ui` follow the theme of the app. */
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { Icon, PRESS_OPACITY, Text, haptics, radius, space, type IconName } from '@/ui';
import { continuous } from '@/ui/theme';

import type { Palette } from './palette';

const TARGET = 44;

export interface BigButtonProps {
  label: string;
  onPress: () => void;
  palette: Palette;
  /** `quiet` = on a panel colour instead of filled. */
  quiet?: boolean;
  icon?: IconName;
  /** To press without looking, with sweaty hands. */
  huge?: boolean;
  disabled?: boolean;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}

export function BigButton({ label, onPress, palette, quiet = false, icon, huge = false, disabled = false, accessibilityLabel = label, style }: BigButtonProps) {
  const color = quiet ? palette.text : palette.onAccent;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={() => {
        haptics.impact();
        onPress();
      }}
      style={({ pressed }) => [styles.big, huge && styles.huge, { backgroundColor: quiet ? (pressed ? palette.pressed : palette.panel) : palette.accent, opacity: disabled ? 0.45 : pressed && !quiet ? 0.8 : 1 }, style]}>
      {icon ? <Icon name={icon} size={18} color={color} /> : null}
      <Text variant={huge ? 'title' : 'bodyStrong'} align="center" style={[styles.label, { color }]}>
        {label}
      </Text>
    </Pressable>
  );
}

export interface BarButtonProps {
  icon: IconName;
  label: string;
  /** One word under it, for what the icon does not say; '' in the same bar, so that all of them line up. */
  caption?: string;
  onPress: () => void;
  palette: Palette;
  /** Crossed out: what it does is off. */
  off?: boolean;
  /** For what turns on and off. */
  selected?: boolean;
  mirrored?: boolean;
}

/** One icon of the bar: bare, and 44 pt to touch. */
export function BarButton({ icon, label, caption, onPress, palette, off = false, selected, mirrored = false }: BarButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={selected === undefined ? undefined : { selected }}
      onPress={() => {
        haptics.tap();
        onPress();
      }}
      style={({ pressed }) => [styles.bar, pressed && styles.pressed]}>
      <View style={[styles.icon, mirrored && styles.mirrored]}>
        <Icon name={icon} size={20} color={selected ? palette.text : palette.muted} />
        {off ? <View style={[styles.slash, { backgroundColor: palette.muted, borderColor: palette.bg }]} /> : null}
      </View>
      {caption === undefined ? null : (
        // Like the labels of a tab bar, it does not grow: there is no room for it.
        <Text variant="caption" maxFontSizeMultiplier={1} numberOfLines={1} style={[styles.caption, { color: selected ? palette.text : palette.muted }]}>
          {caption}
        </Text>
      )}
    </Pressable>
  );
}

export interface PillProps {
  label: string;
  selected: boolean;
  onPress: () => void;
  palette: Palette;
}

export function Pill({ label, selected, onPress, palette }: PillProps) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={{ selected, checked: selected }}
      onPress={() => {
        haptics.tap();
        onPress();
      }}
      style={({ pressed }) => [styles.pill, { backgroundColor: selected ? palette.accent : pressed ? palette.pressed : palette.panel }]}>
      <Text variant="callout" numberOfLines={1} style={{ color: selected ? palette.onAccent : palette.text }}>
        {label}
      </Text>
    </Pressable>
  );
}

export const Pills = ({ label, children }: { label: string; children: ReactNode }) => (
  <View accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.pills}>
    {children}
  </View>
);

const styles = StyleSheet.create({
  big: { minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm, paddingHorizontal: space.lg, paddingVertical: space.sm, borderRadius: radius.md, ...continuous },
  huge: { minHeight: 84, borderRadius: radius.lg },
  label: { flexShrink: 1 },
  bar: { minWidth: TARGET, height: TARGET, alignItems: 'center', justifyContent: 'center' },
  icon: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center' },
  caption: { height: 14, fontSize: 11, lineHeight: 14 },
  pressed: { opacity: PRESS_OPACITY },
  mirrored: { transform: [{ scaleX: -1 }] },
  slash: { position: 'absolute', width: 26, height: 4, borderRadius: 2, borderTopWidth: 1, borderBottomWidth: 1, transform: [{ rotate: '45deg' }] },
  pills: { flexDirection: 'row', gap: space.sm },
  pill: { flex: 1, minHeight: TARGET, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.xs, borderRadius: radius.md, ...continuous },
});
