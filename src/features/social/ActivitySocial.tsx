/**
 * What friends say about one session, for the screens of an activity: photos, like, reactions and
 * comments. `eventId` = its post in the feed; `workoutId` = a completed session of mine.
 */
import { StyleSheet, View } from 'react-native';

import { useFeedPost, usePublishWorkout } from '@/data/queries';
import type { UUID } from '@/domain/types';
import { errorMessage } from '@/lib/logger';
import { useToday } from '@/lib/useToday';
import { Button, ErrorNotice, Loading, radius, space } from '@/ui';

import { showNotice } from './confirm';
import { FeedPhoto } from './FeedPhoto';
import { usePeople } from './people';
import { PostConversation, useCommentField } from './PostConversation';
import { canShare, isMyPost } from './postModel';
import { SocialBar } from './SocialBar';
import { usePostActions } from './usePostActions';

export function ActivitySocial(ref: { eventId: UUID } | { workoutId: UUID }) {
  const query = useFeedPost('eventId' in ref ? { eventId: ref.eventId } : { workoutId: ref.workoutId });
  const publish = usePublishWorkout();
  const people = usePeople();
  const actions = usePostActions(people, useToday());
  const post = query.data;
  const field = useCommentField(post?.id ?? '');

  if (query.isLoading) return <Loading label="Cargando reacciones" />;
  if (query.error && !post) return <ErrorNotice message={errorMessage(query.error, 'No se han podido cargar las reacciones.')} onRetry={() => void query.refetch()} />;
  if (!post) {
    // A session of mine that is not in the feed: a sport I keep to myself, or a post I took out.
    if (!('workoutId' in ref)) return null;
    return (
      <Button
        label="Publicar en Juntos"
        variant="secondary"
        loading={publish.isPending}
        onPress={() => publish.mutate(ref.workoutId, { onError: (error) => showNotice('No se ha podido publicar', errorMessage(error)) })}
        fullWidth
      />
    );
  }
  const mine = isMyPost(post, people.myId);
  const hasMyPhoto = post.photos.some((p) => p.userId === people.myId);
  return (
    <>
      <View style={styles.top}>
        {post.photos.map((p) => (
          <FeedPhoto key={p.id} photoId={p.id} label={`Foto de ${p.displayName}`} style={styles.photo} retry />
        ))}
        {mine && !hasMyPhoto ? <Button label="Añadir foto" icon="camera" variant="secondary" onPress={() => actions.onPhoto(post)} fullWidth /> : null}
        <SocialBar post={post} people={people} hideFaces onReact={() => actions.onReact(post)} onShare={canShare(post, people.myId) ? () => actions.onShare(post) : undefined} onMenu={() => actions.onMenu(post)} />
      </View>
      <PostConversation post={post} people={people} onReply={field.reply} />
      {field.element}
      {actions.element}
    </>
  );
}

const styles = StyleSheet.create({
  top: { gap: space.md },
  photo: { width: '100%', aspectRatio: 4 / 3, borderRadius: radius.lg },
});
