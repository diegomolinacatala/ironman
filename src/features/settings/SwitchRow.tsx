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

/** White in both schemes, as the native iOS thumb. */
const THUMB = '#FFFFFF';

/** A list row with a title and a switch (green when on, as in iOS). Lives inside a `List`: it brings its own padding. */
export function SwitchRow({ icon, title, subtitle, value, onChange, disabled, children }: SwitchRowProps) {
  const { colors } = useTheme();
  // iOS keeps its native white thumb; react-native-web ignores thumbColor for "on" and uses its own props.
  const thumbColor = Platform.OS === 'ios' ? undefined : THUMB;
  const webColors = Platform.OS === 'web' ? { activeThumbColor: THUMB, activeTrackColor: colors.success } : {};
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
          value={value}
          disabled={disabled}
          onValueChange={(next) => {
            haptics.tap();
            onChange(next);
          }}
          trackColor={{ false: colors.borderStrong, true: colors.success }}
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
