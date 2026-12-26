import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useLikePost } from '@/data/queries';
import { STICKER_LABEL } from '@/domain/stickers';
import type { FeedPost } from '@/domain/types';
import { errorMessage, logger } from '@/lib/logger';
import { Icon, Text, fonts, haptics, space, useTheme, type IconName } from '@/ui';

import { showNotice } from './confirm';
import { ReactionFace } from './FeedPhoto';
import type { People } from './people';
import { canRespond } from './postModel';

const FACE = 40;
const MINE = 26;
const FACES = 6;

interface ActionProps {
  icon: IconName;
  /** Instead of the icon. */
  children?: ReactNode;
  label: string;
  count?: number;
  selected?: boolean;
  color?: string;
  onPress: () => void;
}

function Action({ icon, children, label, count = 0, selected, color, onPress }: ActionProps) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={count > 0 ? `${label}, ${count}` : label}
      accessibilityState={{ selected }}
      onPress={() => {
        haptics.tap();
        onPress();
      }}
      style={({ pressed }) => [styles.action, pressed && styles.pressed]}>
      {children ?? <Icon name={icon} size={21} color={color ?? colors.text} weight="medium" />}
      {count > 0 ? (
        <Text variant="callout" style={styles.count}>
          {count}
        </Text>
      ) : null}
    </Pressable>
  );
}

export interface SocialBarProps {
  post: FeedPost;
  people: People;
  /** Where the faces are already on screen below. */
  hideFaces?: boolean;
  onReact: () => void;
  /** Absent where the comments are already on screen. */
  onComment?: () => void;
  onShare?: () => void;
  onMenu?: () => void;
}

/** The faces already on a post, then like, react, comment and, on mine, share. */
export function SocialBar({ post, people, hideFaces = false, onReact, onComment, onShare, onMenu }: SocialBarProps) {
  const { colors } = useTheme();
  const like = useLikePost(post.id);
  const { social } = post;
  const mayRespond = canRespond(post, people.myId);
  const mine = social.reactions.find((r) => r.userId === people.myId);
  const toggle = () =>
    like.mutate(!social.liked, {
      onError: (error) => {
        logger.warn('like failed', error);
        showNotice('No se ha podido guardar', errorMessage(error));
      },
    });
  return (
    <View>
      {social.reactions.length > 0 && !hideFaces ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Reacciones: ${social.reactions.map((r) => `${people.nameOf(r)}, ${r.instant ? 'foto del momento' : STICKER_LABEL[r.sticker]}`).join('; ')}`}
          onPress={onComment}
          style={({ pressed }) => [styles.faces, pressed && styles.pressed]}>
          {social.reactions.slice(0, FACES).map((r) => (
            <ReactionFace key={r.userId} sticker={r.sticker} photoId={r.photoId} instant={r.instant} person={{ name: r.displayName, photo: people.photoOf(r.userId) }} size={FACE} />
          ))}
          {social.reactions.length > FACES ? (
            <Text variant="callout" color="textMuted">
              +{social.reactions.length - FACES}
            </Text>
          ) : null}
        </Pressable>
      ) : null}
      <View style={styles.bar}>
        {mayRespond ? (
          <>
            <Action
              icon={social.liked ? 'heart' : 'heartOutline'}
              label={social.liked ? 'Quitar me gusta' : 'Me gusta'}
              count={social.likes}
              selected={social.liked}
              color={social.liked ? colors.danger : undefined}
              onPress={toggle}
            />
            <Action icon="react" label={mine ? 'Cambiar reacción' : 'Reaccionar'} selected={Boolean(mine)} onPress={onReact}>
              {mine ? <ReactionFace sticker={mine.sticker} photoId={mine.photoId} instant={mine.instant} size={MINE} /> : null}
            </Action>
          </>
        ) : social.likes > 0 ? (
          <View accessible accessibilityLabel={`${social.likes} me gusta`} style={styles.action}>
            <Icon name="heart" size={21} color={colors.textMuted} />
            <Text variant="callout" style={styles.count}>
              {social.likes}
            </Text>
          </View>
        ) : null}
        {onComment ? <Action icon="comment" label="Comentarios" count={social.comments} onPress={onComment} /> : null}
        <View style={styles.flex} />
        {onShare ? <Action icon="share" label="Compartir imagen" onPress={onShare} /> : null}
        {onMenu ? <Action icon="more" label="Opciones de la publicación" onPress={onMenu} /> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  faces: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm, minHeight: 44 },
  bar: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginHorizontal: -space.sm },
  action: { flexDirection: 'row', alignItems: 'center', gap: 6, minWidth: 44, minHeight: 44, paddingHorizontal: space.sm },
  count: { fontFamily: fonts.bodySemibold, fontVariant: ['tabular-nums'] },
  pressed: { opacity: 0.6 },
  flex: { flex: 1 },
});
