/**
 * The social feed in the demo DB: pure functions mirroring migration 20261226000200
 * (`feed_page`, `like_event`, `set_event_reaction`, `add_event_comment`…, docs/ARCHITECTURE.md §38).
 */
import type {
  AppNotification,
  FeedCursor,
  FeedEventType,
  FeedPost,
  FeedPostRef,
  FeedPostSession,
  FeedReactionInput,
  FeedSocial,
  PostComment,
  ReactionPhoto,
  Sport,
  Sticker,
  UUID,
  UserReportDraft,
} from '@/domain/types';
import { STICKER_EMOJI } from '@/domain/stickers';

import { RepositoryError } from '../repository';
import { profileOf, type DemoClock, type DemoDb, type DemoFeedEvent, type DemoPostComment, type DemoFeedPhoto } from './db';
import { displayName, feedForCompletion, notify } from './events';
import { areFriends } from './jointOps';
import { demoRouteFor, demoScore, isBlocked, maskedPayload, visibleActors, withScore } from './socialOps';
import { assertPostComment } from './validation';

const PHOTO_DAYS = 30;
const gone = () => new RepositoryError('not_found', 'Esa publicación ya no está disponible.');

/** The post, when I may see it (mirrors `private.require_event`). */
function requirePost(db: DemoDb, me: UUID, eventId: UUID): DemoFeedEvent {
  const event = db.feed.find((e) => e.id === eventId);
  if (!event || !visibleActors(db, me).has(event.actorId)) throw gone();
  return event;
}

/** Everyone who trained in a shared post (mirrors `private.post_people`). */
function postPeople(db: DemoDb, event: DemoFeedEvent): UUID[] {
  const joint = event.type === 'joint_completed' ? db.jointSessions.find((s) => s.id === event.payload.jointSessionId) : undefined;
  return [...new Set([event.actorId, ...(joint?.participants ?? []).filter((p) => p.status === 'accepted').map((p) => p.userId)])];
}

function requireReactable(db: DemoDb, me: UUID, eventId: UUID): DemoFeedEvent {
  const event = requirePost(db, me, eventId);
  if (event.actorId === me && event.type !== 'joint_completed') throw new RepositoryError('validation', 'Esta publicación es tuya.');
  return event;
}

/** Only for whoever took it and their friends, never once reported or expired; a session's, only with its post. */
function canSeePhoto(db: DemoDb, me: UUID, photo: DemoFeedPhoto | undefined, now: string): photo is DemoFeedPhoto {
  if (!photo || photo.hidden) return false;
  if (photo.kind !== 'saved' && Date.parse(now) - Date.parse(photo.createdAt) > PHOTO_DAYS * 86_400_000) return false;
  if (photo.kind === 'post') {
    const event = db.feed.find((e) => e.id === photo.eventId);
    if (!event || !visibleActors(db, me).has(event.actorId)) return false;
  }
  return photo.userId === me || areFriends(db, photo.userId, me);
}

export function socialFor(db: DemoDb, me: UUID, event: DemoFeedEvent, now: string): FeedSocial {
  const shown = <T extends { eventId: UUID; userId: UUID; createdAt: string }>(rows: readonly T[] | undefined): T[] =>
    (rows ?? [])
      .filter((r) => r.eventId === event.id && !isBlocked(db, r.userId, me) && !isBlocked(db, r.userId, event.actorId))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const likes = shown(db.postLikes);
  const comments = shown(db.postComments);
  return {
    likes: likes.length,
    liked: likes.some((l) => l.userId === me),
    likers: likes.map((l) => ({ userId: l.userId, displayName: displayName(db, l.userId) })),
    reactions: shown(db.kudos).map((k) => {
      const photo = db.feedPhotos?.find((p) => p.id === k.photoId);
      const visible = canSeePhoto(db, me, photo, now);
      return {
        userId: k.userId,
        displayName: displayName(db, k.userId),
        sticker: k.sticker ?? 'clap',
        photoId: visible ? photo.id : null,
        instant: visible && photo.kind === 'instant',
      };
    }),
    comments: comments.length,
    lastComment: comments[0] ? { userId: comments[0].userId, displayName: displayName(db, comments[0].userId), body: comments[0].body } : null,
    muted: db.mutedPosts?.includes(event.id) ?? false,
  };
}

function sessionsFor(db: DemoDb, me: UUID, joint: DemoFeedEvent): FeedPostSession[] {
  const actors = visibleActors(db, me);
  // One track gives away where all of them were.
  const full = postPeople(db, joint).every((id) => profileOf(db, id)?.visibility === 'full');
  return db.feed
    .filter((e) => e.type === 'workout_completed' && e.payload.jointSessionId === joint.payload.jointSessionId && actors.has(e.actorId))
    .flatMap((e): FeedPostSession[] => {
      const w = db.workouts.find((x) => x.id === e.payload.workoutId && x.status === 'completed');
      if (!w) return [];
      return [{
        eventId: e.id,
        userId: e.actorId,
        displayName: displayName(db, e.actorId),
        sport: w.sport,
        durationMin: w.completed?.durationMin ?? null,
        distanceM: w.completed?.distanceM ?? null,
        score: demoScore(db, w),
        route: full ? demoRouteFor(w, false) : null,
      }];
    })
    .sort((a, b) => a.displayName.localeCompare(b.displayName, 'es'));
}

function postFor(db: DemoDb, me: UUID, event: DemoFeedEvent, now: string): FeedPost {
  const actor = profileOf(db, event.actorId);
  if (!actor) throw gone();
  const full = actor.id === me || actor.visibility === 'full';
  const workout = event.type === 'workout_completed' ? db.workouts.find((w) => w.id === event.payload.workoutId && w.status === 'completed') : undefined;
  const { durationMin, distanceM } = workout?.completed ?? {};
  return {
    id: event.id,
    type: event.type,
    createdAt: event.createdAt,
    actor: { id: actor.id, username: actor.username, displayName: actor.displayName },
    payload: {
      ...withScore(db, event.type, maskedPayload(event.payload, actor, me)),
      ...(durationMin !== undefined ? { durationMin: Math.round(durationMin) } : {}),
      ...(distanceM !== undefined ? { distanceM: Math.round(distanceM) } : {}),
    },
    startTime: full ? (workout?.startTime ?? null) : null,
    route: full && workout ? demoRouteFor(workout, false) : null,
    sessions: event.type === 'joint_completed' ? sessionsFor(db, me, event) : [],
    photos: (db.feedPhotos ?? [])
      .filter((p) => p.kind === 'post' && p.eventId === event.id && canSeePhoto(db, me, p, now))
      .map((p) => ({ id: p.id, userId: p.userId, displayName: displayName(db, p.userId) })),
    social: socialFor(db, me, event, now),
  };
}

/** Newest first, the id breaking ties, like the server's cursor. */
const newestFirst = (a: FeedCursor, b: FeedCursor) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id);

export function feedPageFor(
  db: DemoDb,
  me: UUID,
  { before, sport, limit }: { before?: FeedCursor | null; sport?: Sport | null; limit: number },
  now: string,
): FeedPost[] {
  const actors = new Set([...visibleActors(db, me)].filter((id) => !db.mutedFriends?.includes(id)));
  const mine = db.feed.filter((e) => actors.has(e.actorId));
  // When everyone in a quedada has finished, its shared post replaces each one's own.
  const together = new Set(mine.filter((e) => e.type === 'joint_completed').map((e) => e.payload.jointSessionId));
  return mine
    .filter((e) => !(e.type === 'workout_completed' && e.payload.jointSessionId && together.has(e.payload.jointSessionId)))
    .filter((e) => !sport || e.payload.sport === sport)
    .filter((e) => !before || newestFirst(before, e) < 0)
    .sort(newestFirst)
    .slice(0, limit)
    .map((e) => postFor(db, me, e, now));
}

export function feedPostFor(db: DemoDb, me: UUID, ref: FeedPostRef, now: string): FeedPost | null {
  // My session leads to the shared post after a quedada.
  const joint = 'workoutId' in ref ? db.workouts.find((w) => w.id === ref.workoutId && w.userId === me && w.status === 'completed')?.jointSessionId : undefined;
  const shared = joint ? db.feed.find((e) => e.type === 'joint_completed' && e.payload.jointSessionId === joint && visibleActors(db, me).has(e.actorId)) : undefined;
  const event = shared ?? db.feed.find((e) => {
    if ('eventId' in ref) return e.id === ref.eventId;
    if ('raceId' in ref) return e.type === 'race_added' && e.payload.raceId === ref.raceId;
    return e.actorId === me && e.type === 'workout_completed' && e.payload.workoutId === ref.workoutId;
  });
  return event && visibleActors(db, me).has(event.actorId) ? postFor(db, me, event, now) : null;
}

export function deletePostIn(db: DemoDb, me: UUID, eventId: UUID): DemoDb {
  const event = db.feed.find((e) => e.id === eventId && e.actorId === me);
  if (!event) throw gone();
  return {
    ...db,
    feed: db.feed.filter((e) => e !== event),
    kudos: db.kudos.filter((k) => k.eventId !== eventId),
    postLikes: db.postLikes?.filter((l) => l.eventId !== eventId),
    postComments: db.postComments?.filter((c) => c.eventId !== eventId),
    feedPhotos: db.feedPhotos?.filter((p) => p.eventId !== eventId || p.hidden),
  };
}

/** Posts a completed session kept out of the feed (mirrors `publish_workout`). */
export function publishIn(db: DemoDb, me: UUID, workoutId: UUID, clock: DemoClock): DemoDb {
  const w = db.workouts.find((x) => x.id === workoutId && x.userId === me && x.status === 'completed' && x.sport !== 'rest');
  if (!w) throw new RepositoryError('not_found', 'Ese entreno ya no está disponible.');
  if (feedPostFor(db, me, { workoutId }, clock.now)) return db;
  if (profileOf(db, me)?.visibility === 'busy') throw new RepositoryError('validation', 'Has elegido que tus amigos no vean tus entrenos.');
  return { ...feedForCompletion({ ...db, hiddenSports: [] }, w, clock), hiddenSports: db.hiddenSports };
}

/** My photo of a session, one per post; null removes it (mirrors `set_post_photo`). */
export function postPhotoIn(db: DemoDb, me: UUID, eventId: UUID, image: string | null, clock: DemoClock): DemoDb {
  const event = requirePost(db, me, eventId);
  if (!postPeople(db, event).includes(me)) throw new RepositoryError('forbidden', 'Solo puedes poner fotos en tus publicaciones.');
  const others = (db.feedPhotos ?? []).filter((p) => p.eventId !== eventId || p.userId !== me || p.hidden);
  return { ...db, feedPhotos: image ? [...others, { id: clock.newId(), userId: me, kind: 'post', sticker: null, eventId, image, createdAt: clock.now }] : others };
}

/** Mirrors `private.post_noun`. */
function postNoun(type: FeedEventType, whose: 'tu' | 'su', owner?: string): string {
  if (type === 'joint_confirmed' || type === 'joint_completed') return 'vuestra quedada';
  const noun = type === 'workout_completed' ? 'entreno' : type === 'race_added' ? 'carrera' : 'actividad';
  return owner === undefined ? `${whose} ${noun}` : `${noun === 'entreno' ? 'el' : 'la'} ${noun} de ${owner}`;
}

/** Whether `to` should hear what `from` does on a post. Only Diego mutes in the demo. */
function wantsNews(db: DemoDb, to: UUID, event: DemoFeedEvent, from: UUID): boolean {
  return to !== from && !isBlocked(db, to, from) && visibleActors(db, to).has(event.actorId) && !(to === db.meId && db.mutedPosts?.includes(event.id));
}

/** Once per person and post, grouped while unread (mirrors `private.notify_reaction`). */
function notifyReaction(db: DemoDb, from: UUID, event: DemoFeedEvent, title: string, mark: string | null, clock: DemoClock): DemoDb {
  const name = event.payload.title ?? event.payload.name;
  const body = typeof name === 'string' ? name : '';
  return postPeople(db, event).filter((to) => wantsNews(db, to, event, from)).reduce((acc, to) => {
    const about = acc.notifications.filter((n) => n.userId === to && n.type === 'kudos' && n.data.eventId === event.id);
    const people = (n: AppNotification) => (Array.isArray(n.data.fromUserIds) ? n.data.fromUserIds : [n.data.fromUserId]);
    if (about.some((n) => people(n).includes(from))) return acc;
    const unread = about.find((n) => !n.readAt);
    if (!unread) {
      return notify(acc, to, { type: 'kudos', title, body: [mark, body].filter(Boolean).join(' '), data: { url: '/together', eventId: event.id, fromUserId: from, fromUserIds: [from] } }, clock);
    }
    const grouped: AppNotification = {
      ...unread,
      title: `${displayName(db, from)} y ${people(unread).length} más han reaccionado a ${postNoun(event.type, 'tu')}`,
      body,
      createdAt: clock.now,
      data: { ...unread.data, fromUserId: from, fromUserIds: [...people(unread), from] },
    };
    return { ...acc, notifications: [grouped, ...acc.notifications.filter((n) => n !== unread)] };
  }, db);
}

export function likeIn(db: DemoDb, me: UUID, eventId: UUID, liked: boolean, clock: DemoClock): DemoDb {
  const event = requireReactable(db, me, eventId);
  const likes = db.postLikes ?? [];
  const had = likes.some((l) => l.eventId === eventId && l.userId === me);
  if (had === liked) return db;
  if (!liked) return { ...db, postLikes: likes.filter((l) => !(l.eventId === eventId && l.userId === me)) };
  const next = { ...db, postLikes: [...likes, { eventId, userId: me, createdAt: clock.now }] };
  return notifyReaction(next, me, event, `A ${displayName(db, me)} le gusta ${postNoun(event.type, 'tu')}`, null, clock);
}

/** Instant photos go with their reaction (mirrors `private.on_reaction_photo_dropped`). */
function withoutUnusedInstants(db: DemoDb): DemoDb {
  const used = new Set(db.kudos.map((k) => k.photoId));
  return { ...db, feedPhotos: db.feedPhotos?.filter((p) => p.kind !== 'instant' || p.hidden || used.has(p.id)) };
}

export function postReactionIn(db: DemoDb, me: UUID, eventId: UUID, reaction: FeedReactionInput | null, clock: DemoClock): DemoDb {
  const event = requireReactable(db, me, eventId);
  const current = db.kudos.find((k) => k.eventId === eventId && k.userId === me);
  const others = db.kudos.filter((k) => k !== current);
  if (!reaction) return withoutUnusedInstants({ ...db, kudos: others });

  const photos = db.feedPhotos ?? [];
  let photo: DemoFeedPhoto | undefined;
  if ('image' in reaction) photo = { id: clock.newId(), userId: me, kind: 'instant', sticker: 'clap', image: reaction.image, createdAt: clock.now };
  if ('photoId' in reaction) {
    photo = photos.find((p) => p.id === reaction.photoId && p.userId === me && p.kind === 'saved' && !p.hidden);
    if (!photo) throw new RepositoryError('not_found', 'Esa foto ya no existe.');
  }
  const sticker = 'sticker' in reaction ? reaction.sticker : (photo?.sticker ?? 'clap');
  const next = withoutUnusedInstants({
    ...db,
    feedPhotos: 'image' in reaction && photo ? [...photos, photo] : db.feedPhotos,
    kudos: [...others, { eventId, userId: me, sticker, photoId: photo?.id ?? null, createdAt: current?.createdAt ?? clock.now }],
  });
  if (current) return next;
  const how = photo ? 'ha reaccionado con una foto a' : 'ha reaccionado a';
  const mark = photo?.kind === 'instant' ? null : STICKER_EMOJI[sticker];
  return notifyReaction(next, me, event, `${displayName(db, me)} ${how} ${postNoun(event.type, 'tu')}`, mark, clock);
}

/** Mirrors `delete_post_reaction`. */
export function dropReactionIn(db: DemoDb, me: UUID, eventId: UUID, userId: UUID): DemoDb {
  if (requirePost(db, me, eventId).actorId !== me && userId !== me) throw new RepositoryError('forbidden', 'Solo puedes quitar reacciones de tus publicaciones.');
  return withoutUnusedInstants({ ...db, kudos: db.kudos.filter((k) => k.eventId !== eventId || k.userId !== userId) });
}

// ---------------------------------------------------------------------------
// Saved photos
// ---------------------------------------------------------------------------

export function myPhotosFor(db: DemoDb, me: UUID): ReactionPhoto[] {
  return (db.feedPhotos ?? [])
    .flatMap((p) => (p.userId === me && p.kind === 'saved' && !p.hidden && p.sticker ? [{ id: p.id, sticker: p.sticker, image: p.image }] : []));
}

export function savePhotoIn(db: DemoDb, me: UUID, sticker: Sticker, image: string, clock: DemoClock): DemoDb {
  const photos = db.feedPhotos ?? [];
  const old = photos.find((p) => p.userId === me && p.kind === 'saved' && p.sticker === sticker && !p.hidden);
  const photo: DemoFeedPhoto = { id: clock.newId(), userId: me, kind: 'saved', sticker, image, createdAt: clock.now };
  return {
    ...db,
    feedPhotos: [...photos.filter((p) => p !== old), photo],
    kudos: old ? db.kudos.map((k) => (k.photoId === old.id ? { ...k, photoId: photo.id } : k)) : db.kudos,
  };
}

export function deletePhotoIn(db: DemoDb, me: UUID, photoId: UUID): DemoDb {
  const photo = db.feedPhotos?.find((p) => p.id === photoId && p.userId === me && !p.hidden);
  if (!photo) throw new RepositoryError('not_found', 'Esa foto ya no existe.');
  return {
    ...db,
    feedPhotos: db.feedPhotos?.filter((p) => p !== photo),
    kudos: db.kudos.map((k) => (k.photoId === photoId ? { ...k, photoId: null } : k)),
  };
}

export function photoFor(db: DemoDb, me: UUID, photoId: UUID, now: string): string | null {
  const photo = db.feedPhotos?.find((p) => p.id === photoId);
  return canSeePhoto(db, me, photo, now) ? photo.image : null;
}

/** What a report does at once: a reported photo disappears for everyone (mirrors `report_user`). */
export function reportIn(db: DemoDb, report: UserReportDraft): DemoDb {
  if (report.context !== 'photo') return db;
  const photo = db.feedPhotos?.find((p) => p.id === report.targetId && p.userId === report.userId && !p.hidden);
  if (!photo) throw new RepositoryError('not_found', 'Esa foto ya no existe.');
  return { ...db, feedPhotos: db.feedPhotos?.map((p) => (p === photo ? { ...p, hidden: true } : p)) };
}

// ---------------------------------------------------------------------------
// Comments
// ---------------------------------------------------------------------------

function toComment(db: DemoDb, me: UUID, c: DemoPostComment): PostComment {
  const { likedBy, ...comment } = c;
  const author = db.feed.find((e) => e.id === c.eventId)?.actorId;
  return {
    ...comment,
    displayName: displayName(db, c.userId),
    username: profileOf(db, c.userId)?.username ?? '',
    likes: likedBy.length,
    liked: likedBy.includes(me),
    canDelete: c.userId === me || author === me,
  };
}

export function commentsFor(db: DemoDb, me: UUID, eventId: UUID): PostComment[] {
  const event = requirePost(db, me, eventId);
  return (db.postComments ?? [])
    .filter((c) => c.eventId === eventId && !isBlocked(db, c.userId, me) && !isBlocked(db, c.userId, event.actorId))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .map((c) => toComment(db, me, c));
}

export function addPostCommentIn(db: DemoDb, me: UUID, eventId: UUID, body: string, clock: DemoClock): { db: DemoDb; comment: PostComment } {
  const event = requirePost(db, me, eventId);
  const comment: DemoPostComment = { id: clock.newId(), eventId, userId: me, body: assertPostComment(body), createdAt: clock.now, likedBy: [] };
  const comments = [...(db.postComments ?? []), comment];
  const words = comment.body.toLowerCase().match(/@[a-z0-9_.]{3,24}/g)?.flatMap((w) => [w.slice(1), w.slice(1).replace(/\.+$/, '')]) ?? [];
  const named = new Set(db.profiles.filter((p) => words.includes(p.username)).map((p) => p.id));
  const heard = new Set([...postPeople(db, event), ...comments.filter((c) => c.eventId === eventId).map((c) => c.userId), ...named]);
  const about = (reader: UUID) =>
    reader === event.actorId ? postNoun(event.type, 'tu') : me === event.actorId ? postNoun(event.type, 'su') : postNoun(event.type, 'su', displayName(db, event.actorId));
  const next = [...heard]
    .filter((id) => wantsNews(db, id, event, me))
    .reduce(
      (acc, id) => {
        const mention = named.has(id);
        // One per post while unread; a mention only gives way to another by the same person.
        const unread = acc.notifications.find((n) => n.userId === id && n.type === 'joint_comment' && n.data.eventId === eventId && !n.readAt && Boolean(n.data.mention) === mention && (!mention || n.data.fromUserId === me));
        return notify({ ...acc, notifications: acc.notifications.filter((n) => n !== unread) }, id, {
          type: 'joint_comment',
          title: `${displayName(db, me)} ${mention ? 'te ha mencionado en un comentario' : `ha comentado ${about(id)}`}`,
          body: comment.body,
          data: { url: '/together', eventId, commentId: comment.id, fromUserId: me, ...(mention ? { mention: true } : {}) },
        }, clock);
      },
      { ...db, postComments: comments } as DemoDb,
    );
  return { db: next, comment: toComment(next, me, comment) };
}

export function deletePostCommentIn(db: DemoDb, me: UUID, commentId: UUID): DemoDb {
  const comment = db.postComments?.find((c) => c.id === commentId);
  if (!comment || !toComment(db, me, comment).canDelete) throw new RepositoryError('not_found', 'Ese comentario ya no existe.');
  return { ...db, postComments: db.postComments?.filter((c) => c !== comment), notifications: db.notifications.filter((n) => n.data.commentId !== commentId) };
}

export function likeCommentIn(db: DemoDb, me: UUID, commentId: UUID, liked: boolean): DemoDb {
  const comment = db.postComments?.find((c) => c.id === commentId);
  if (!comment) throw new RepositoryError('not_found', 'Ese comentario ya no existe.');
  requirePost(db, me, comment.eventId);
  const likedBy = [...comment.likedBy.filter((id) => id !== me), ...(liked ? [me] : [])];
  return { ...db, postComments: db.postComments?.map((c) => (c === comment ? { ...c, likedBy } : c)) };
}
