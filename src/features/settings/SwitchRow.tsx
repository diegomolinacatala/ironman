import type { ReactNode } from 'react';
import { Platform, StyleSheet, Switch, View } from 'react-native';

import { Icon, Text, haptics, space, useTheme, type IconName } from '@/ui';

export interface SwitchRowProps {
  /** Bare glyph, so the row lines up with the glyph rows of Tú. */
  icon?: IconName;
  title: string;
  /** Data only («Con aviso 30 min antes»), never a description of the feature. */
  subtitle?: string;
  value: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
  /** Extra controls shown under the row while enabled (times, chips…). */
  children?: ReactNode;
}

/** A list row with a title and a switch. Lives inside a `List`: it brings its own padding. */
export function SwitchRow({ icon, title, subtitle, value, onChange, disabled, children }: SwitchRowProps) {
  const { colors } = useTheme();
  // iOS keeps its native white thumb; react-native-web ignores thumbColor for "on" and uses its own props.
  const thumbColor = Platform.OS === 'ios' ? undefined : value ? colors.onAccent : colors.surface;
  const webColors = Platform.OS === 'web' ? { activeThumbColor: colors.onAccent, activeTrackColor: colors.accent } : {};
  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        {icon ? <Icon name={icon} size={22} color={colors.textMuted} /> : null}
        <View style={styles.text}>
          <Text variant="body">{title}</Text>
          {subtitle ? (
            <Text variant="caption" color="textMuted">
              {subtitle}
            </Text>
          ) : null}
        </View>
        <Switch
          accessibilityLabel={title}
          accessibilityHint={subtitle}
          value={value}
          disabled={disabled}
          onValueChange={(next) => {
            haptics.tap();
            onChange(next);
          }}
          trackColor={{ false: colors.borderStrong, true: colors.accent }}
          thumbColor={thumbColor}
          ios_backgroundColor={colors.borderStrong}
          {...webColors}
        />
      </View>
      {value && children ? <View style={styles.extra}>{children}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingVertical: space.sm, paddingHorizontal: space.lg, gap: space.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 44 },
  text: { flex: 1, gap: 2 },
  extra: { gap: space.sm, paddingBottom: space.sm },
});
