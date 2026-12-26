/** The social feed over its RPCs (migration 20261226000200, docs/ARCHITECTURE.md §38). */
import { SPORTS, type FeedPost, type FeedReactionInput, type FeedSocial, type PostComment, type ReactionPhoto, type Sport, type Sticker, type UUID } from '@/domain/types';

import { assertPostComment } from '../demo/validation';
import { RepositoryError, type Repository } from '../repository';
import { run, runVoid, type SupabaseCtx } from './base';
import { parseFeedPost, parseFeedPosts, parseFeedSocial, parsePostComment, parsePostComments, parseReactionPhotos } from './feedParsers';
import { asArray, asString, oneOf } from './narrow';

export type FeedMethods = Pick<
  Repository,
  | 'listFeedPage'
  | 'getFeedPost'
  | 'deleteFeedPost'
  | 'setPostLike'
  | 'setPostReaction'
  | 'listPostComments'
  | 'addPostComment'
  | 'deletePostComment'
  | 'setCommentLike'
  | 'listReactionPhotos'
  | 'saveReactionPhoto'
  | 'deleteReactionPhoto'
  | 'getFeedPhoto'
  | 'publishWorkout'
  | 'deletePostReaction'
  | 'setPostPhoto'
  | 'setPostMuted'
  | 'listHiddenSports'
  | 'setHiddenSports'
  | 'listMutedFriends'
  | 'setFriendMuted'
>;

export function feedApi({ client }: SupabaseCtx): FeedMethods {
  return {
    async listFeedPage({ before, sport, limit }): Promise<FeedPost[]> {
      const page = client.rpc('feed_page', {
        p_before: before?.createdAt ?? null,
        p_before_id: before?.id ?? null,
        p_limit: limit,
        p_sport: sport ?? null,
      });
      return parseFeedPosts(await run<unknown>('listFeedPage', page));
    },
    async getFeedPost(ref): Promise<FeedPost | null> {
      const args = 'eventId' in ref ? { p_event_id: ref.eventId } : 'workoutId' in ref ? { p_workout_id: ref.workoutId } : { p_race_id: ref.raceId };
      return parseFeedPost(await run<unknown>('getFeedPost', client.rpc('get_feed_post', args)));
    },
    async deleteFeedPost(eventId: UUID): Promise<void> {
      await runVoid('deleteFeedPost', client.rpc('delete_feed_post', { p_event_id: eventId }));
    },
    async publishWorkout(workoutId: UUID): Promise<FeedPost> {
      const post = parseFeedPost(await run<unknown>('publishWorkout', client.rpc('publish_workout', { p_workout_id: workoutId }), 'No se ha podido publicar.'));
      if (!post) throw new RepositoryError('unknown', 'No se ha podido publicar.');
      return post;
    },
    async setPostLike(eventId: UUID, liked: boolean): Promise<FeedSocial> {
      return parseFeedSocial(await run<unknown>('setPostLike', client.rpc('like_event', { p_event_id: eventId, p_like: liked })));
    },
    async setPostReaction(eventId: UUID, reaction: FeedReactionInput | null): Promise<FeedSocial> {
      const args = {
        p_event_id: eventId,
        p_sticker: reaction && 'sticker' in reaction ? reaction.sticker : null,
        p_photo_id: reaction && 'photoId' in reaction ? reaction.photoId : null,
        p_image: reaction && 'image' in reaction ? reaction.image : null,
      };
      return parseFeedSocial(await run<unknown>('setPostReaction', client.rpc('set_event_reaction', args), 'No se ha podido enviar la reacción.'));
    },
    async deletePostReaction(eventId: UUID, userId: UUID): Promise<FeedSocial> {
      return parseFeedSocial(await run<unknown>('deletePostReaction', client.rpc('delete_post_reaction', { p_event_id: eventId, p_user_id: userId })));
    },
    async setPostPhoto(eventId: UUID, image: string | null): Promise<void> {
      await runVoid('setPostPhoto', client.rpc('set_post_photo', { p_event_id: eventId, p_image: image }), 'No se ha podido guardar la foto.');
    },
    async setPostMuted(eventId: UUID, muted: boolean): Promise<void> {
      await runVoid('setPostMuted', client.rpc('set_post_muted', { p_event_id: eventId, p_muted: muted }));
    },
    async listPostComments(eventId: UUID): Promise<PostComment[]> {
      return parsePostComments(await run<unknown>('listPostComments', client.rpc('list_event_comments', { p_event_id: eventId })));
    },
    async addPostComment(eventId: UUID, body: string): Promise<PostComment> {
      const args = { p_event_id: eventId, p_body: assertPostComment(body) };
      const comment = parsePostComment(await run<unknown>('addPostComment', client.rpc('add_event_comment', args), 'No se ha podido enviar el comentario.'));
      if (!comment) throw new RepositoryError('unknown', 'No se ha podido enviar el comentario.');
      return comment;
    },
    async deletePostComment(commentId: UUID): Promise<void> {
      await runVoid('deletePostComment', client.rpc('delete_event_comment', { p_comment_id: commentId }));
    },
    async setCommentLike(commentId: UUID, liked: boolean): Promise<void> {
      await runVoid('setCommentLike', client.rpc('like_event_comment', { p_comment_id: commentId, p_like: liked }));
    },
    async listReactionPhotos(): Promise<ReactionPhoto[]> {
      return parseReactionPhotos(await run<unknown>('listReactionPhotos', client.rpc('my_reaction_photos')));
    },
    async saveReactionPhoto(sticker: Sticker, image: string): Promise<void> {
      await runVoid('saveReactionPhoto', client.rpc('save_reaction_photo', { p_sticker: sticker, p_image: image }), 'No se ha podido guardar la foto.');
    },
    async deleteReactionPhoto(photoId: UUID): Promise<void> {
      await runVoid('deleteReactionPhoto', client.rpc('delete_reaction_photo', { p_photo_id: photoId }));
    },
    async getFeedPhoto(photoId: UUID): Promise<string | null> {
      return asString(await run<unknown>('getFeedPhoto', client.rpc('get_feed_photo', { p_photo_id: photoId })));
    },
    async listMutedFriends(): Promise<UUID[]> {
      return asArray(await run<unknown>('listMutedFriends', client.rpc('list_muted_friends'))).flatMap((id) => asString(id) ?? []);
    },
    async setFriendMuted(friendId: UUID, muted: boolean): Promise<void> {
      await runVoid('setFriendMuted', client.rpc('set_friend_muted', { p_user: friendId, p_muted: muted }));
    },
    async listHiddenSports(): Promise<Sport[]> {
      return asArray(await run<unknown>('listHiddenSports', client.rpc('my_hidden_sports'))).flatMap((s) => oneOf(s, SPORTS) ?? []);
    },
    async setHiddenSports(sports: readonly Sport[]): Promise<void> {
      await runVoid('setHiddenSports', client.rpc('set_hidden_sports', { p_sports: [...sports] }));
    },
  };
}
