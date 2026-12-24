import { Pressable, StyleSheet, View } from 'react-native';

import type { AppNotification } from '@/domain/types';
import { Button, Text, haptics, space, useTheme } from '@/ui';

import { relativeTime } from './relativeTime';

export interface NotificationRowProps {
  notification: AppNotification;
  onPress: () => void;
  /** One more thing to do from the row («Devolver»). */
  action?: { label: string; onPress: () => void };
}

/** Plain inbox row: title (bold while unread), body, time at the right and an unread dot. */
export function NotificationRow({ notification, onPress, action }: NotificationRowProps) {
  const { colors } = useTheme();
  const unread = notification.readAt === null;
  const when = relativeTime(notification.createdAt);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${unread ? 'No leído. ' : ''}${notification.title}. ${notification.body} ${when}`}
      onPress={() => {
        haptics.tap();
        onPress();
      }}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surfacePressed }]}>
      <View style={styles.text}>
        <Text variant={unread ? 'bodyStrong' : 'body'} numberOfLines={2}>
          {notification.title}
        </Text>
        {notification.body ? (
          <Text variant="callout" color="textMuted" numberOfLines={2}>
            {notification.body}
          </Text>
        ) : null}
        {action ? <Button label={action.label} variant="secondary" size="sm" onPress={action.onPress} style={styles.action} /> : null}
      </View>
      <View style={styles.meta}>
        <Text variant="caption" color="textMuted">
          {when}
        </Text>
        {unread ? <View style={[styles.dot, { backgroundColor: colors.accentInk }]} /> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md, paddingVertical: space.md, paddingHorizontal: space.lg, minHeight: 52 },
  text: { flex: 1, gap: 2 },
  action: { alignSelf: 'flex-start', marginTop: space.sm },
  meta: { alignItems: 'flex-end', gap: space.xs },
  dot: { width: 8, height: 8, borderRadius: 4 },
});
