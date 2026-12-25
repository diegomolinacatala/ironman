/**
 * Parsers for the jsonb of the social feed (`feed_page`, `get_feed_post`, `like_event`…,
 * docs/ARCHITECTURE.md §38). Pure; malformed parts are dropped.
 */
import {
  SPORTS,
  STICKERS,
  type FeedPerson,
  type FeedPhoto,
  type FeedPost,
  type FeedPostSession,
  type FeedReaction,
  type FeedSocial,
  type PostComment,
  type ReactionPhoto,
} from '@/domain/types';

import { FEED_TYPES } from './mappersRpc';
import { asArray, asNumber, asString, isRecord, oneOf, oneOfOr, type JsonRecord } from './narrow';

const each = <T>(value: unknown, parse: (item: JsonRecord) => T | null): T[] =>
  asArray(value).flatMap((item) => {
    const parsed = isRecord(item) ? parse(item) : null;
    return parsed === null ? [] : [parsed];
  });

function parsePerson(value: JsonRecord): FeedPerson | null {
  const userId = asString(value.userId);
  return userId ? { userId, displayName: asString(value.displayName) ?? '' } : null;
}

function parseReaction(value: JsonRecord): FeedReaction | null {
  const person = parsePerson(value);
  const sticker = oneOf(value.sticker, STICKERS);
  if (!person || !sticker) return null;
  return { ...person, sticker, photoId: asString(value.photoId), instant: value.instant === true };
}

export function parseFeedSocial(value: unknown): FeedSocial {
  const v = isRecord(value) ? value : {};
  const last = isRecord(v.lastComment) ? v.lastComment : null;
  const lastBy = last && parsePerson(last);
  return {
    likes: asNumber(v.likes) ?? 0,
    liked: v.liked === true,
    likers: each(v.likers, parsePerson),
    reactions: each(v.reactions, parseReaction),
    comments: asNumber(v.comments) ?? 0,
    lastComment: lastBy ? { ...lastBy, body: asString(last.body) ?? '' } : null,
    muted: v.muted === true,
  };
}

function parseSession(value: JsonRecord): FeedPostSession | null {
  const person = parsePerson(value);
  const eventId = asString(value.eventId);
  const sport = oneOf(value.sport, SPORTS);
  if (!person || !eventId || !sport) return null;
  return {
    ...person,
    eventId,
    sport,
    durationMin: asNumber(value.durationMin),
    distanceM: asNumber(value.distanceM),
    score: asNumber(value.score),
    route: asString(value.route),
  };
}

function parsePhoto(value: JsonRecord): FeedPhoto | null {
  const person = parsePerson(value);
  const id = asString(value.id);
  return person && id ? { ...person, id } : null;
}

/** Null when it is not a post (or `get_feed_post` found none). */
export function parseFeedPost(value: unknown): FeedPost | null {
  if (!isRecord(value) || !isRecord(value.actor)) return null;
  const id = asString(value.id);
  const createdAt = asString(value.createdAt);
  const actorId = asString(value.actor.id);
  if (!id || !createdAt || !actorId) return null;
  return {
    id,
    type: oneOfOr(value.type, FEED_TYPES, 'plan_updated'),
    createdAt,
    actor: { id: actorId, username: asString(value.actor.username) ?? '', displayName: asString(value.actor.displayName) ?? '' },
    payload: isRecord(value.payload) ? value.payload : {},
    startTime: asString(value.startTime),
    route: asString(value.route),
    sessions: each(value.sessions, parseSession),
    photos: each(value.photos, parsePhoto),
    social: parseFeedSocial(value.social),
  };
}

export function parseFeedPosts(value: unknown): FeedPost[] {
  return each(value, parseFeedPost);
}

export function parsePostComment(value: unknown): PostComment | null {
  if (!isRecord(value)) return null;
  const person = parsePerson(value);
  const id = asString(value.id);
  const eventId = asString(value.eventId);
  const createdAt = asString(value.createdAt);
  if (!person || !id || !eventId || !createdAt) return null;
  return {
    ...person,
    id,
    eventId,
    username: asString(value.username) ?? '',
    body: asString(value.body) ?? '',
    createdAt,
    likes: asNumber(value.likes) ?? 0,
    liked: value.liked === true,
    canDelete: value.canDelete === true,
  };
}

export function parsePostComments(value: unknown): PostComment[] {
  return each(value, parsePostComment);
}

export function parseReactionPhotos(value: unknown): ReactionPhoto[] {
  return each(value, (v) => {
    const id = asString(v.id);
    const sticker = oneOf(v.sticker, STICKERS);
    const image = asString(v.image);
    return id && sticker && image ? { id, sticker, image } : null;
  });
}
