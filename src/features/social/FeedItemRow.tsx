/**
 * Feed entry: "Álex completó Rodaje Z2 · 1h 10'" with sport badge, relative
 * time and a kudos toggle (optimistic while the request is in flight).
 */
import { Pressable, StyleSheet, View } from 'react-native';

import type { FeedItem, ISODate, UUID } from '@/domain/types';
import { useToggleKudos } from '@/data/queries';
import { errorMessage, logger } from '@/lib/logger';
import { Avatar, Icon, Text, fonts, haptics, radius, space, sportIcon, useTheme } from '@/ui';

import { showNotice } from './confirm';
import { describeFeedItem } from './feedText';
import { relativeTime } from './relativeTime';

export interface FeedItemRowProps {
  item: FeedItem;
  myId: UUID | null;
  today: ISODate;
  /** My display name: "contigo" in "entrenó contigo". */
  myName?: string | null;
}

function KudosButton({ item, isMine }: { item: FeedItem; isMine: boolean }) {
  const { colors } = useTheme();
  const toggle = useToggleKudos();
  const optimistic = toggle.isPending;
  const hasKudoed = optimistic ? !item.hasKudoed : item.hasKudoed;
  const count = Math.max(0, item.kudosCount + (optimistic ? (item.hasKudoed ? -1 : 1) : 0));
  // Kudos is the one warm touch in the feed: a rose heart when given.
  const color = hasKudoed ? colors.danger : colors.textMuted;
  const label = isMine
    ? `${count} ${count === 1 ? 'aplauso' : 'aplausos'}`
    : `${hasKudoed ? 'Quitar aplauso' : 'Dar aplauso'}. ${count} en total`;

  const onPress = async () => {
    haptics.tap();
    try {
      await toggle.mutateAsync(item.id);
    } catch (e) {
      logger.warn('toggle kudos failed', e);
      showNotice('No se ha podido guardar', errorMessage(e));
    }
  };

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: hasKudoed, disabled: isMine || optimistic }}
      disabled={isMine || optimistic}
      hitSlop={8}
      onPress={() => void onPress()}
      style={({ pressed }) => [styles.kudos, pressed && { backgroundColor: colors.surfacePressed }]}>
      <Icon name={hasKudoed ? 'heart' : 'heartOutline'} size={18} color={color} />
      <Text variant="caption" style={[styles.count, { color }]}>
        {count}
      </Text>
    </Pressable>
  );
}

export function FeedItemRow({ item, myId, today, myName = null }: FeedItemRowProps) {
  const text = describeFeedItem(item, myId, today, myName);
  const isMine = myId !== null && item.actor.id === myId;
  const when = relativeTime(item.createdAt);
  const { sport } = useTheme();
  return (
    <View style={styles.row}>
      <Avatar name={item.actor.displayName || item.actor.username} size={36} />
      <View style={styles.body} accessible accessibilityLabel={`${text.actor} ${text.action}. ${text.detail ?? ''} ${when}`}>
        <Text variant="callout">
          <Text variant="bodyStrong">{text.actor}</Text> {text.action}
        </Text>
        <Text variant="caption" color="textMuted">
          {[text.detail, when].filter(Boolean).join(' · ')}
        </Text>
      </View>
      <View style={styles.side}>
        {text.sport ? <Icon name={sportIcon(text.sport)} size={20} color={sport(text.sport).base} /> : null}
        <KudosButton item={item} isMine={isMine} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: space.md, paddingVertical: space.sm, paddingHorizontal: space.lg, alignItems: 'center' },
  count: { fontFamily: fonts.bodySemibold, fontVariant: ['tabular-nums'] },
  body: { flex: 1, gap: 2 },
  side: { alignItems: 'center', flexDirection: 'row', gap: space.xs },
  kudos: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 44,
    minWidth: 44,
    justifyContent: 'center',
    paddingHorizontal: space.sm,
    borderRadius: radius.pill,
  },
});
