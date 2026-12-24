import { Pressable, StyleSheet, View } from 'react-native';

import { useLikePost } from '@/data/queries';
import { STICKER_LABEL } from '@/domain/stickers';
import type { FeedPost, UUID } from '@/domain/types';
import { errorMessage, logger } from '@/lib/logger';
import { Icon, Text, fonts, haptics, space, useTheme, type IconName } from '@/ui';

import { showNotice } from './confirm';
import { ReactionFace } from './FeedPhoto';
import { canRespond } from './postModel';

const FACE = 28;
const FACES = 6;

interface ActionProps {
  icon: IconName;
  label: string;
  count?: number;
  selected?: boolean;
  color?: string;
  onPress?: () => void;
}

function Action({ icon, label, count = 0, selected, color, onPress }: ActionProps) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={count > 0 ? `${label}, ${count}` : label}
      accessibilityState={{ selected, disabled: !onPress }}
      disabled={!onPress}
      onPress={() => {
        haptics.tap();
        onPress?.();
      }}
      style={({ pressed }) => [styles.action, pressed && styles.pressed]}>
      <Icon name={icon} size={21} color={color ?? (onPress ? colors.text : colors.textMuted)} weight="medium" />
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
  myId: UUID | null;
  onReact: () => void;
  /** Absent where the comments are already on screen. */
  onComment?: () => void;
  onShare?: () => void;
  onMenu?: () => void;
}

/** The faces already on a post, then like, react, comment and, on mine, share. */
export function SocialBar({ post, myId, onReact, onComment, onShare, onMenu }: SocialBarProps) {
  const { colors } = useTheme();
  const like = useLikePost(post.id);
  const { social } = post;
  const mayRespond = canRespond(post, myId);
  const mine = social.reactions.find((r) => r.userId === myId);
  const toggle = () =>
    like.mutate(!social.liked, {
      onError: (error) => {
        logger.warn('like failed', error);
        showNotice('No se ha podido guardar', errorMessage(error));
      },
    });
  return (
    <View>
      {social.reactions.length > 0 ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Reacciones: ${social.reactions.map((r) => `${r.displayName}, ${STICKER_LABEL[r.sticker]}`).join('; ')}`}
          onPress={onComment}
          style={({ pressed }) => [styles.faces, pressed && styles.pressed]}>
          {social.reactions.slice(0, FACES).map((r) => (
            <ReactionFace key={r.userId} sticker={r.sticker} photoId={r.photoId} instant={r.instant} size={FACE} />
          ))}
          {social.reactions.length > FACES ? (
            <Text variant="callout" color="textMuted">
              +{social.reactions.length - FACES}
            </Text>
          ) : null}
        </Pressable>
      ) : null}
      <View style={styles.bar}>
        <Action
          icon={social.liked ? 'heart' : 'heartOutline'}
          label={social.liked ? 'Quitar me gusta' : 'Me gusta'}
          count={social.likes}
          selected={social.liked}
          color={social.liked ? colors.danger : undefined}
          onPress={mayRespond ? toggle : undefined}
        />
        {mayRespond ? <Action icon="react" label={mine ? 'Cambiar reacción' : 'Reaccionar'} selected={Boolean(mine)} onPress={onReact} /> : null}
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
  action: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minWidth: 44, minHeight: 44, paddingHorizontal: space.sm },
  count: { fontFamily: fonts.bodySemibold, fontVariant: ['tabular-nums'] },
  pressed: { opacity: 0.6 },
  flex: { flex: 1 },
});
