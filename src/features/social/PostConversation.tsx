/** Who liked a post, the faces that reacted and the comments; and the field to write one, for wherever each screen keeps it. */
import { useRef, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View, type TextInputInstance } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';

import { useAddPostComment, useDeletePostComment, useDeletePostReaction, useLikeComment, usePostComments } from '@/data/queries';
import { STICKER_LABEL } from '@/domain/stickers';
import type { FeedPost, FeedReaction, PostComment, UUID } from '@/domain/types';
import { useActionSheet } from '@/features/workouts/actionSheet';
import { errorMessage, logger } from '@/lib/logger';
import { Avatar, Button, ErrorNotice, Icon, IconButton, Loading, Section, Sheet, Text, TextField, haptics, radius, space, useSheetTarget, useTheme } from '@/ui';

import { confirmAction, showNotice } from './confirm';
import { FeedPhoto, ReactionFace } from './FeedPhoto';
import type { People } from './people';
import { isMyPost } from './postModel';
import { relativeTime } from './relativeTime';
import { useModeration } from './useModeration';

const COMMENT_MAX = 500;

export function PostConversation({ post, people, onReply, now = new Date() }: { post: FeedPost; people: People; onReply: (username: string) => void; now?: Date }) {
  const { colors } = useTheme();
  const { likers, likes, reactions } = post.social;
  return (
    <>
      {likes > 0 ? (
        <View style={styles.likers} accessible accessibilityLabel={`Me gusta: ${people.namesOf(likers, likes)}`}>
          <Icon name="heart" size={16} color={colors.textMuted} />
          <Text variant="callout" color="textMuted" style={styles.flex}>
            {people.namesOf(likers, likes)}
          </Text>
        </View>
      ) : null}
      {reactions.length > 0 ? <Faces post={post} people={people} /> : null}
      <Comments post={post} people={people} onReply={onReply} now={now} />
    </>
  );
}

function Faces({ post, people }: { post: FeedPost; people: People }) {
  const sheet = useSheetTarget<FeedReaction>();
  const remove = useDeletePostReaction(post.id);
  const moderation = useModeration();
  const client = useQueryClient();
  const shown = sheet.value;
  const mine = shown?.userId === people.myId;
  const takeOff = async (reaction: FeedReaction) => {
    try {
      await remove.mutateAsync(reaction.userId);
      sheet.close();
    } catch (error) {
      logger.warn('reaction not removed', error);
      showNotice('No se ha podido quitar', errorMessage(error));
    }
  };
  return (
    <Section title="Reacciones">
      <View style={styles.faces}>
        {post.social.reactions.map((r) => (
          <Pressable
            key={r.userId}
            accessibilityRole="button"
            accessibilityLabel={`${people.nameOf(r)}: ${r.instant ? 'foto del momento' : `${STICKER_LABEL[r.sticker]}${r.photoId ? ', con su cara' : ''}`}`}
            onPress={() => {
              haptics.tap();
              sheet.open(r);
            }}
            style={({ pressed }) => [styles.face, pressed && styles.pressed]}>
            <ReactionFace sticker={r.sticker} photoId={r.photoId} instant={r.instant} person={{ name: r.displayName, photo: people.photoOf(r.userId) }} size={64} />
            <Text variant="caption" style={styles.faceName}>
              {people.nameOf(r)}
            </Text>
          </Pressable>
        ))}
      </View>
      <Sheet visible={sheet.visible} onClose={sheet.close} title={shown ? people.nameOf(shown) : ''} overline={shown ? (shown.instant ? 'Foto del momento' : STICKER_LABEL[shown.sticker]) : undefined}>
        {shown ? (
          <View style={styles.viewer}>
            {shown.photoId ? <FeedPhoto photoId={shown.photoId} label={`Foto de ${shown.displayName}`} style={styles.big} retry /> : <ReactionFace sticker={shown.sticker} size={120} />}
            {mine || isMyPost(post, people.myId) ? <Button label="Quitar reacción" variant="danger" loading={remove.isPending} onPress={() => void takeOff(shown)} fullWidth /> : null}
            {!mine && shown.photoId ? (
              <Button
                label="Denunciar foto"
                variant="secondary"
                fullWidth
                onPress={() => {
                  const { photoId } = shown;
                  moderation.report({ userId: shown.userId, displayName: shown.displayName }, 'photo', photoId, () => {
                    client.removeQueries({ queryKey: ['feed_photo', photoId] });
                    sheet.close();
                  });
                }}
              />
            ) : null}
          </View>
        ) : null}
      </Sheet>
    </Section>
  );
}

function CommentRow({ comment, people, now, onReply, onMore }: { comment: PostComment; people: People; now: Date; onReply?: () => void; onMore: () => void }) {
  const { colors } = useTheme();
  const like = useLikeComment(comment.eventId);
  const toggle = () => {
    haptics.tap();
    like.mutate(
      { commentId: comment.id, liked: !comment.liked },
      { onError: (error) => showNotice('No se ha podido guardar', errorMessage(error)) },
    );
  };
  return (
    <View style={styles.comment}>
      <Avatar name={comment.displayName} photo={people.photoOf(comment.userId)} size={32} />
      <View style={styles.flex}>
        <Text variant="caption" color="textMuted">
          {people.nameOf(comment)} · {relativeTime(comment.createdAt, now)}
        </Text>
        <Text variant="body">{comment.body}</Text>
        <View style={styles.commentActions}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${comment.liked ? 'Quitar me gusta' : 'Me gusta'}${comment.likes ? `, ${comment.likes}` : ''}`}
            accessibilityState={{ selected: comment.liked }}
            onPress={toggle}
            style={({ pressed }) => [styles.small, pressed && styles.pressed]}>
            <Icon name={comment.liked ? 'heart' : 'heartOutline'} size={16} color={comment.liked ? colors.danger : colors.textMuted} />
            {comment.likes > 0 ? (
              <Text variant="caption" color="textMuted">
                {comment.likes}
              </Text>
            ) : null}
          </Pressable>
          {onReply ? (
            <Pressable accessibilityRole="button" onPress={onReply} style={({ pressed }) => [styles.small, pressed && styles.pressed]}>
              <Text variant="caption" color="accentInk">
                Responder
              </Text>
            </Pressable>
          ) : null}
        </View>
      </View>
      <IconButton icon="more" accessibilityLabel={`Opciones del comentario de ${comment.displayName}`} onPress={onMore} />
    </View>
  );
}

/** The field to comment on a post, with «Responder». Render `element` once. */
export function useCommentField(postId: UUID): { reply: (username: string) => void; element: ReactNode } {
  const add = useAddPostComment(postId);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);
  const field = useRef<TextInputInstance>(null);
  const text = draft.trim();

  // A ref, not `add.isPending`: the return key can fire twice before the next render.
  const sending = useRef(false);
  const send = async () => {
    if (!text || sending.current) return;
    sending.current = true;
    setError(null);
    try {
      await add.mutateAsync(text);
      haptics.tap();
      setDraft('');
    } catch (e) {
      logger.warn('comment failed', e);
      setError(errorMessage(e, 'No se ha podido enviar el comentario.'));
    } finally {
      sending.current = false;
    }
  };
  return {
    reply: (username) => {
      setDraft((d) => (d.includes(`@${username}`) ? d : `@${username} ${d}`));
      field.current?.focus();
    },
    element: (
      <View style={styles.composer}>
        {error ? <ErrorNotice message={error} /> : null}
        <View style={styles.write}>
          <View style={styles.flex}>
            <TextField
              ref={field}
              value={draft}
              onChangeText={(value) => {
                setError(null);
                setDraft(value);
              }}
              maxLength={COMMENT_MAX}
              placeholder="Comentario"
              accessibilityLabel="Escribe un comentario"
              returnKeyType="send"
              onSubmitEditing={() => void send()}
            />
          </View>
          <IconButton icon="send" accessibilityLabel="Enviar" variant="accent" size={44} onPress={() => void send()} disabled={text.length === 0 || add.isPending} />
        </View>
      </View>
    ),
  };
}

function Comments({ post, people, onReply, now }: { post: FeedPost; people: People; onReply: (username: string) => void; now: Date }) {
  const comments = usePostComments(post.id);
  const remove = useDeletePostComment(post.id);
  const moderation = useModeration();
  const menu = useActionSheet();
  const list = comments.data ?? [];

  const erase = async (comment: PostComment) => {
    const ok = await confirmAction({ title: '¿Borrar el comentario?', confirmLabel: 'Borrar', destructive: true });
    if (!ok) return;
    try {
      await remove.mutateAsync(comment.id);
    } catch (e) {
      showNotice('No se ha podido borrar', errorMessage(e));
    }
  };
  const more = (comment: PostComment) => {
    const target = { userId: comment.userId, displayName: comment.displayName };
    const mine = comment.userId === people.myId;
    menu.open({
      title: mine ? 'Tu comentario' : comment.displayName,
      actions: [
        ...(comment.canDelete ? [{ label: 'Borrar comentario', destructive: true, onPress: () => void erase(comment) }] : []),
        ...(mine ? [] : moderation.actions(target, 'post_comment', { targetId: comment.id }).map((a) => ({ label: a.label, destructive: a.destructive, onPress: a.onSelect }))),
      ],
    });
  };
  if (!comments.isLoading && !comments.error && list.length === 0) return null;

  return (
    <Section title="Comentarios">
      {comments.isLoading ? <Loading label="Cargando comentarios" /> : null}
      {comments.error ? <ErrorNotice message={errorMessage(comments.error, 'No se han podido cargar los comentarios.')} onRetry={() => void comments.refetch()} /> : null}
      {list.length > 0 ? (
        <View style={styles.list}>
          {list.map((c) => (
            <CommentRow key={c.id} comment={c} people={people} now={now} onReply={c.userId === people.myId ? undefined : () => onReply(c.username)} onMore={() => more(c)} />
          ))}
        </View>
      ) : null}
      {menu.element}
    </Section>
  );
}

const styles = StyleSheet.create({
  faces: { flexDirection: 'row', flexWrap: 'wrap', gap: space.lg },
  face: { alignItems: 'center', gap: space.sm, width: 72 },
  faceName: { textAlign: 'center' },
  viewer: { alignItems: 'center', gap: space.lg },
  big: { width: '100%', maxWidth: 360, aspectRatio: 1, borderRadius: radius.lg },
  list: { gap: space.lg },
  comment: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  commentActions: { flexDirection: 'row', gap: space.md, marginLeft: -space.xs },
  small: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44, minWidth: 44, paddingHorizontal: space.xs },
  composer: { gap: space.sm },
  write: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  likers: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  flex: { flex: 1 },
  pressed: { opacity: 0.6 },
});
