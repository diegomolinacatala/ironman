/**
 * Feed entry: "Álex completó Rodaje Z2 · 1h 10'" with sport badge, relative
 * time, the nota of the session and the reactions: one sticker per person out of six.
 */
import { router, type Href } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { STICKERS, type FeedItem, type ISODate, type Sticker, type UUID } from '@/domain/types';
import { useReactToFeedItem } from '@/data/queries';
import { errorMessage, logger } from '@/lib/logger';
import { Avatar, Icon, Text, fonts, haptics, radius, space, sportIcon, useTheme } from '@/ui';

import { showNotice } from './confirm';
import { describeFeedItem, feedScore } from './feedText';
import { relativeTime } from './relativeTime';
import { STICKER_EMOJI, STICKER_LABEL, reactionLabel, reactionSummary } from './stickers';

export interface FeedItemRowProps {
  item: FeedItem;
  myId: UUID | null;
  today: ISODate;
  /** My display name: "contigo" in "entrenó contigo". */
  myName?: string | null;
}

/** My sticker (or an empty heart) and how many reactions the entry has; opens the sticker row. */
function ReactionButton({ item, isMine, open, onPress }: { item: FeedItem; isMine: boolean; open: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  const color = item.mySticker ? colors.text : colors.textMuted;
  const total = `${item.kudosCount} ${item.kudosCount === 1 ? 'reacción' : 'reacciones'}`;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={isMine ? total : `${item.mySticker ? 'Cambiar reacción' : 'Reaccionar'}. ${total}`}
      accessibilityState={{ expanded: open, disabled: isMine }}
      disabled={isMine}
      hitSlop={8}
      onPress={onPress}
      style={({ pressed }) => [styles.kudos, pressed && { backgroundColor: colors.surfacePressed }]}>
      {item.mySticker ? <Text variant="body">{STICKER_EMOJI[item.mySticker]}</Text> : <Icon name="heartOutline" size={18} color={color} />}
      <Text variant="caption" style={[styles.count, { color }]}>
        {item.kudosCount}
      </Text>
    </Pressable>
  );
}

/** The six stickers; the one I left is marked and tapping it again takes it back. */
function StickerRow({ item, onDone }: { item: FeedItem; onDone: () => void }) {
  const { colors } = useTheme();
  const react = useReactToFeedItem();
  const choose = async (sticker: Sticker) => {
    haptics.tap();
    try {
      await react.mutateAsync({ id: item.id, sticker });
      onDone();
    } catch (e) {
      logger.warn('react to feed item failed', e);
      showNotice('No se ha podido guardar', errorMessage(e));
    }
  };
  return (
    <View style={styles.stickers}>
      {STICKERS.map((sticker) => {
        const selected = item.mySticker === sticker;
        return (
          <Pressable
            key={sticker}
            accessibilityRole="button"
            accessibilityLabel={selected ? `Quitar ${STICKER_LABEL[sticker]}` : STICKER_LABEL[sticker]}
            accessibilityState={{ selected, disabled: react.isPending }}
            disabled={react.isPending}
            onPress={() => void choose(sticker)}
            style={({ pressed }) => [styles.sticker, (selected || pressed) && { backgroundColor: colors.surfacePressed }]}>
            <Text variant="title">{STICKER_EMOJI[sticker]}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function FeedItemRow({ item, myId, today, myName = null }: FeedItemRowProps) {
  const text = describeFeedItem(item, myId, today, myName);
  const isMine = myId !== null && item.actor.id === myId;
  const when = relativeTime(item.createdAt);
  const { sport } = useTheme();
  const [open, setOpen] = useState(false);
  const summary = reactionSummary(item.reactions);
  const score = feedScore(item);
  // A completed session opens: my own on its screen, a friend's on its numbers.
  const workoutId = item.type === 'workout_completed' && typeof item.payload.workoutId === 'string' ? item.payload.workoutId : null;
  const href: Href | null = workoutId ? (isMine ? `/workout/${workoutId}` : `/activity/${item.id}`) : null;
  return (
    <View>
      <View style={styles.row}>
        <Avatar name={item.actor.displayName || item.actor.username} photo={item.actor.avatarUrl} size={36} />
        <Pressable
          style={({ pressed }) => [styles.body, pressed && href ? styles.pressed : null]}
          disabled={!href}
          onPress={() => (href ? router.push(href) : undefined)}
          accessibilityRole={href ? 'button' : undefined}
          accessibilityHint={href ? 'Abre la actividad' : undefined}
          accessibilityLabel={`${text.actor} ${text.action}. ${text.detail ?? ''} ${when}. ${reactionLabel(item.reactions)}`}>
          <Text variant="callout">
            <Text variant="bodyStrong">{text.actor}</Text> {text.action}
          </Text>
          <Text variant="caption" color="textMuted">
            {[text.detail, when].filter(Boolean).join(' · ')}
          </Text>
          {summary ? <Text variant="caption">{summary}</Text> : null}
        </Pressable>
        <View style={styles.side}>
          {score !== null ? (
            <View style={styles.score} accessible accessibilityLabel={`Nota ${score} sobre 100`}>
              <Text variant="bodyStrong" style={styles.count}>
                {score}
              </Text>
              <Text variant="caption" color="textMuted">
                nota
              </Text>
            </View>
          ) : null}
          {text.sport ? <Icon name={sportIcon(text.sport)} size={20} color={sport(text.sport).base} /> : null}
          <ReactionButton item={item} isMine={isMine} open={open} onPress={() => setOpen((v) => !v)} />
        </View>
      </View>
      {open && !isMine ? <StickerRow item={item} onDone={() => setOpen(false)} /> : null}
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
  score: { alignItems: 'center', minWidth: 36 },
  pressed: { opacity: 0.6 },
  stickers: { flexDirection: 'row', justifyContent: 'flex-end', gap: space.xs, paddingHorizontal: space.lg, paddingBottom: space.sm },
  sticker: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill },
});
