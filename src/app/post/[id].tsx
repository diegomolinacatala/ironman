import { router, useLocalSearchParams } from 'expo-router';

import { useFeedPost } from '@/data/queries';
import { PostCard } from '@/features/social/PostCard';
import { PostConversation, useCommentField } from '@/features/social/PostConversation';
import { SocialBar } from '@/features/social/SocialBar';
import { usePeople } from '@/features/social/people';
import { isMyPost, sessionOf } from '@/features/social/postModel';
import { usePostActions } from '@/features/social/usePostActions';
import { FormScreen } from '@/features/workouts/FormScreen';
import { errorMessage } from '@/lib/logger';
import { useToday } from '@/lib/useToday';
import { EmptyState, ErrorNotice, Loading, Screen } from '@/ui';

const leave = () => (router.canGoBack() ? router.back() : router.replace('/together'));

/** /post/[id]: one post of the feed with its reactions and comments. `?by=race` = the id is a race's. */
export default function PostScreen() {
  const { id, by } = useLocalSearchParams<{ id: string; by?: string }>();
  const today = useToday();
  const query = useFeedPost(by === 'race' ? { raceId: id } : { eventId: id });
  const people = usePeople();
  const actions = usePostActions(people, today, leave);
  const post = query.data;
  const field = useCommentField(post?.id ?? id);

  if (query.isLoading) {
    return (
      <Screen scroll={false}>
        <Loading label="Cargando publicación" />
      </Screen>
    );
  }
  if (query.error) {
    return (
      <Screen scroll={false}>
        <ErrorNotice message={errorMessage(query.error, 'No se ha podido cargar la publicación.')} onRetry={() => void query.refetch()} />
      </Screen>
    );
  }
  if (!post) {
    return (
      <Screen scroll={false}>
        <EmptyState title={by === 'race' ? 'Esta carrera no está en Juntos' : 'Publicación no disponible'} />
      </Screen>
    );
  }
  const share = sessionOf(post, today) && isMyPost(post, people.myId) ? () => actions.onShare(post) : undefined;
  return (
    <FormScreen inSheet onRefresh={() => void query.refetch()} refreshing={query.isRefetching} footer={field.element}>
      <PostCard post={post} people={people} today={today} live onMenu={actions.onMenu} onReact={actions.onReact} onShare={actions.onShare}>
        <SocialBar post={post} people={people} hideFaces onReact={() => actions.onReact(post)} onShare={share} />
      </PostCard>
      <PostConversation post={post} people={people} onReply={field.reply} />
      {actions.element}
    </FormScreen>
  );
}
