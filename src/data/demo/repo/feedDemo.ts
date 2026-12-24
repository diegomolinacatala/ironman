import type { UUID } from '@/domain/types';

import { RepositoryError, type Repository } from '../../repository';
import type { FeedMethods } from '../../supabase/feedApi';
import {
  addPostCommentIn,
  commentsFor,
  deletePhotoIn,
  deletePostCommentIn,
  deletePostIn,
  dropReactionIn,
  feedPageFor,
  feedPostFor,
  likeCommentIn,
  likeIn,
  myPhotosFor,
  photoFor,
  postPhotoIn,
  postReactionIn,
  publishIn,
  savePhotoIn,
  socialFor,
} from '../feedOps';
import type { DemoClock, DemoDb } from '../db';
import { areFriends } from '../jointOps';
import { requireMe, type DemoDeps } from './common';

const toggled = <T>(list: readonly T[] | undefined, item: T, on: boolean): T[] => [...(list ?? []).filter((x) => x !== item), ...(on ? [item] : [])];

/** The social feed (docs/ARCHITECTURE.md §38). The author answers the first comment after `friendDelayMs`. */
export function feedDemo({ store, friendDelayMs }: DemoDeps): FeedMethods {
  const change = async (op: (db: DemoDb, me: UUID, clock: DemoClock) => DemoDb) => {
    const me = await requireMe(store);
    await store.update((db, clock) => ({ db: op(db, me, clock), result: undefined }));
  };
  const socialAfter = async (eventId: UUID, op: (db: DemoDb, me: UUID, clock: DemoClock) => DemoDb) => {
    const me = await requireMe(store);
    return store.update((db, clock) => {
      const next = op(db, me, clock);
      const event = next.feed.find((e) => e.id === eventId);
      if (!event) throw new RepositoryError('not_found', 'Esa publicación ya no está disponible.');
      return { db: next, result: socialFor(next, me, event, clock.now) };
    });
  };
  const read = async <T>(op: (db: DemoDb, me: UUID, now: string) => T): Promise<T> => {
    const me = await requireMe(store);
    return op(await store.read(), me, store.clock().now);
  };
  const friendReplies = (eventId: UUID) =>
    store.later(friendDelayMs, async () => {
      await store.update((db, clock) => {
        const event = db.feed.find((e) => e.id === eventId);
        if (!event || event.actorId === db.meId || db.postComments?.some((c) => c.eventId === eventId && c.userId === event.actorId)) return { db, result: undefined };
        return { db: addPostCommentIn(db, event.actorId, eventId, 'Gracias. El próximo, contigo.', clock).db, result: undefined };
      });
      store.emit(['feed', 'notifications']);
    });

  const methods: Pick<Repository, keyof FeedMethods> = {
    listFeedPage: (page) => read((db, me, now) => feedPageFor(db, me, page, now)),
    getFeedPost: (ref) => read((db, me, now) => feedPostFor(db, me, ref, now)),
    async publishWorkout(workoutId) {
      await change((db, me, clock) => publishIn(db, me, workoutId, clock));
      const post = await read((db, me, now) => feedPostFor(db, me, { workoutId }, now));
      if (!post) throw new RepositoryError('unknown', 'No se ha podido publicar.');
      return post;
    },
    deleteFeedPost: (eventId) => change((db, me) => deletePostIn(db, me, eventId)),
    setPostLike: (eventId, liked) => socialAfter(eventId, (db, me, clock) => likeIn(db, me, eventId, liked, clock)),
    setPostReaction: (eventId, reaction) => socialAfter(eventId, (db, me, clock) => postReactionIn(db, me, eventId, reaction, clock)),
    deletePostReaction: (eventId, userId) => socialAfter(eventId, (db, me) => dropReactionIn(db, me, eventId, userId)),
    setPostPhoto: (eventId, image) => change((db, me, clock) => postPhotoIn(db, me, eventId, image, clock)),
    setPostMuted: (eventId, muted) => change((db) => ({ ...db, mutedPosts: toggled(db.mutedPosts, eventId, muted) })),
    listPostComments: (eventId) => read((db, me) => commentsFor(db, me, eventId)),
    async addPostComment(eventId, body) {
      const me = await requireMe(store);
      const comment = await store.update((db, clock) => {
        const added = addPostCommentIn(db, me, eventId, body, clock);
        return { db: added.db, result: added.comment };
      });
      friendReplies(eventId);
      return comment;
    },
    deletePostComment: (commentId) => change((db, me) => deletePostCommentIn(db, me, commentId)),
    setCommentLike: (commentId, liked) => change((db, me) => likeCommentIn(db, me, commentId, liked)),
    listReactionPhotos: () => read(myPhotosFor),
    saveReactionPhoto: (sticker, image) => change((db, me, clock) => savePhotoIn(db, me, sticker, image, clock)),
    deleteReactionPhoto: (photoId) => change((db, me) => deletePhotoIn(db, me, photoId)),
    getFeedPhoto: (photoId) => read((db, me, now) => photoFor(db, me, photoId, now)),
    listMutedFriends: () => read((db) => db.mutedFriends ?? []),
    setFriendMuted: (friendId, muted) =>
      change((db, me) => {
        if (muted && !areFriends(db, me, friendId)) throw new RepositoryError('not_found', 'Esa persona ya no está entre tus amigos.');
        return { ...db, mutedFriends: toggled(db.mutedFriends, friendId, muted) };
      }),
    listHiddenSports: () => read((db) => db.hiddenSports ?? []),
    setHiddenSports: (sports) => change((db) => ({ ...db, hiddenSports: [...sports] })),
  };
  return methods;
}
