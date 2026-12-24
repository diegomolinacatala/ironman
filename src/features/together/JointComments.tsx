/**
 * Short messages of a quedada ("¿Llevo geles?", "Salgo 5 min tarde"):
 * participants only. Newest at the bottom, composer under the list.
 */
import { useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { isPendingId } from '@/data/optimistic';
import { useAddJointComment, useJointComments } from '@/data/queries';
import type { JointComment, UUID } from '@/domain/types';
import { showActionMenu } from '@/features/social/confirm';
import { relativeTime } from '@/features/social/relativeTime';
import { useModeration } from '@/features/social/useModeration';
import { errorMessage, logger } from '@/lib/logger';
import { ErrorNotice, IconButton, Section, SkeletonBlocks, Text, TextField, haptics, radius, space, useTheme } from '@/ui';

export const COMMENT_MAX = 500;

export interface JointCommentsProps {
  sessionId: UUID;
  myId: UUID | null;
  /** False for a cancelled quedada or when I said I won't go: read only. */
  canWrite: boolean;
  now?: Date;
}

interface CommentRowProps {
  comment: JointComment;
  isMe: boolean;
  now: Date;
  /** Others' messages only: opens Denunciar / Bloquear. */
  onMore?: () => void;
}

function CommentRow({ comment, isMe, now, onMore }: CommentRowProps) {
  const { colors } = useTheme();
  return (
    <Pressable
      style={[styles.bubbleRow, isMe && styles.mine]}
      onLongPress={onMore}
      disabled={!onMore}
      accessibilityLabel={`${isMe ? 'Tú' : comment.displayName}: ${comment.body}`}
      accessibilityHint={onMore ? 'Mantén pulsado para denunciar o bloquear' : undefined}
      accessibilityActions={onMore ? [{ name: 'longpress', label: 'Denunciar o bloquear' }] : undefined}
      onAccessibilityAction={onMore ? () => onMore() : undefined}>
      <View style={[styles.bubble, { backgroundColor: isMe ? colors.selected : colors.surface }]}>
        {isMe ? null : (
          <Text variant="caption" color="textMuted">
            {comment.displayName} · {relativeTime(comment.createdAt, now)}
          </Text>
        )}
        <Text variant="body" style={isMe ? { color: colors.onSelected } : undefined}>
          {comment.body}
        </Text>
        {isPendingId(comment.id) ? (
          <Text variant="caption" style={{ color: colors.onSelected }}>
            Enviando…
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

export function JointComments({ sessionId, myId, canWrite, now = new Date() }: JointCommentsProps) {
  const comments = useJointComments(sessionId);
  const add = useAddJointComment();
  const moderation = useModeration();
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);
  const text = draft.trim();

  // A ref, not `add.isPending`: the return key can fire twice before the next render.
  const sending = useRef(false);
  const send = async () => {
    if (!text || sending.current) return;
    sending.current = true;
    setError(null);
    // The bubble is already in the list: the field is free for the next message.
    setDraft('');
    haptics.tap();
    try {
      await add.mutateAsync({ sessionId, body: text });
    } catch (e) {
      logger.warn('joint comment failed', e);
      setDraft((current) => current || text);
      setError(errorMessage(e, 'No se ha podido enviar el mensaje.'));
    } finally {
      sending.current = false;
    }
  };

  const list = comments.data ?? [];
  return (
    <Section title="Mensajes">
      {comments.isLoading ? <SkeletonBlocks label="Cargando mensajes" shape="messages" /> : null}
      {comments.error ? (
        <ErrorNotice message={errorMessage(comments.error, 'No se han podido cargar los mensajes.')} onRetry={() => void comments.refetch()} />
      ) : null}
      {list.length > 0 ? (
        <View style={styles.list}>
          {list.map((c) => (
            <CommentRow
              key={c.id}
              comment={c}
              isMe={c.userId === myId}
              now={now}
              onMore={
                c.userId === myId
                  ? undefined
                  : () =>
                      showActionMenu(
                        c.displayName,
                        moderation.actions({ userId: c.userId, displayName: c.displayName }, 'comment', { targetId: c.id }),
                      )
              }
            />
          ))}
        </View>
      ) : null}
      {canWrite ? (
        <View style={styles.composer}>
          <View style={styles.flex}>
            <TextField
              value={draft}
              onChangeText={(value) => {
                setError(null);
                setDraft(value);
              }}
              maxLength={COMMENT_MAX}
              placeholder="Mensaje"
              accessibilityLabel="Escribe un mensaje"
              returnKeyType="send"
              onSubmitEditing={() => void send()}
            />
          </View>
          <IconButton icon="send" accessibilityLabel="Enviar" variant="accent" onPress={() => void send()} disabled={text.length === 0 || add.isPending} />
        </View>
      ) : null}
      {error ? <ErrorNotice message={error} /> : null}
    </Section>
  );
}

const styles = StyleSheet.create({
  list: { gap: space.sm },
  bubbleRow: { flexDirection: 'row', justifyContent: 'flex-start' },
  mine: { justifyContent: 'flex-end' },
  bubble: { maxWidth: '82%', borderRadius: radius.lg, borderCurve: 'continuous', paddingHorizontal: space.md, paddingVertical: space.sm, gap: 2 },
  composer: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  flex: { flex: 1 },
});
