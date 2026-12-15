import { StyleSheet, View } from 'react-native';

import { Icon, Text, space, useTheme, type IconName } from '@/ui';

import type { StatusTone } from './garminModel';

const TONE_ICON: Record<StatusTone, IconName> = {
  success: 'checkCircle',
  warning: 'warning',
  danger: 'warning',
  muted: 'link',
};

/** Connection state: a small glyph and the word. Colour is never the only signal. */
export function StatusPill({ tone, label }: { tone: StatusTone; label: string }) {
  const { colors } = useTheme();
  const color = tone === 'muted' ? colors.textMuted : colors[tone];
  return (
    <View accessibilityLabel={`Estado: ${label}`} style={styles.pill}>
      <Icon name={TONE_ICON[tone]} size={14} color={color} />
      <Text variant="callout" style={{ color }}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: { flexDirection: 'row', alignItems: 'center', gap: space.xs, alignSelf: 'flex-start' },
});
