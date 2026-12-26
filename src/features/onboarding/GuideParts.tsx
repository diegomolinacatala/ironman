import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { Card, Icon, Text, iconSize, radius, readableTextOn, space, useTheme, type IconName } from '@/ui';

export interface GuideItem {
  /** Ignored: guides are numbered text, no glyphs (§3). */
  icon?: IconName;
  text: string;
  detail?: string;
}

/** Numbered steps: the number, one short line, and the value to copy or press under it when there is one. */
export function NumberedSteps({ items }: { items: readonly GuideItem[]; startIndex?: number }) {
  return (
    <View accessibilityRole="list" style={styles.steps}>
      {items.map((item, i) => (
        <View
          key={item.text}
          style={styles.item}
          accessible
          accessibilityLabel={`Paso ${i + 1}: ${item.text}. ${item.detail ?? ''}`}>
          <Text variant="metricSmall" color="textMuted" style={styles.number} allowFontScaling={false}>
            {i + 1}
          </Text>
          <View style={styles.itemBody}>
            <Text variant="body">{item.text}</Text>
            {item.detail ? (
              <Text variant="callout" color="textMuted">
                {item.detail}
              </Text>
            ) : null}
          </View>
        </View>
      ))}
    </View>
  );
}

/** Big success state: a green check badge, a headline and an optional message/children (regular text colours). */
export function SuccessHero({ title, message, children }: { title: string; message?: string; children?: ReactNode }) {
  const { colors } = useTheme();
  return (
    <Card padding="lg" style={styles.success}>
      <View accessible accessibilityRole="summary" accessibilityLiveRegion="polite" style={styles.successHead}>
        <View testID="success-check" style={[styles.check, { backgroundColor: colors.success }]}>
          <Icon name="check" size={iconSize.sm} color={readableTextOn(colors.success)} weight="bold" />
        </View>
        <View style={styles.flex}>
          <Text variant="heading">{title}</Text>
          {message ? (
            <Text variant="callout" color="textMuted">
              {message}
            </Text>
          ) : null}
        </View>
      </View>
      {children}
    </Card>
  );
}

/** Spinner + message for long async work ("Conectando con Garmin…"). */
export function WorkingState({ title, message }: { title: string; message?: string }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.working, { backgroundColor: colors.surface }]} accessibilityLiveRegion="polite">
      <ActivityIndicator size="large" color={colors.accentInk} />
      <Text variant="heading" align="center">
        {title}
      </Text>
      {message ? (
        <Text variant="callout" color="textMuted" align="center">
          {message}
        </Text>
      ) : null}
    </View>
  );
}

/** Small inline status with an icon (colour is never the only signal). */
export function StatusLine({ icon, text, tone = 'muted', busy = false }: { icon: IconName; text: string; tone?: 'muted' | 'success' | 'warning'; busy?: boolean }) {
  const { colors } = useTheme();
  const color = tone === 'success' ? colors.success : tone === 'warning' ? colors.warning : colors.textMuted;
  return (
    <View style={styles.status} accessibilityLiveRegion="polite">
      {busy ? <ActivityIndicator size="small" color={color} /> : <Icon name={icon} size={16} color={color} />}
      <Text variant="callout" style={[styles.flex, { color: tone === 'muted' ? colors.textMuted : colors.text }]}>
        {text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  steps: { gap: space.lg },
  item: { flexDirection: 'row', gap: space.md, alignItems: 'flex-start' },
  number: { width: 24, textAlign: 'center' },
  itemBody: { flex: 1, gap: 2, paddingTop: 2 },
  success: { gap: space.md },
  successHead: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  check: { width: 28, height: 28, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  working: { alignItems: 'center', gap: space.md, padding: space.xl, borderRadius: radius.lg },
  status: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 24 },
});
