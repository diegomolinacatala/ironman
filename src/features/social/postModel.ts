/** What a card of the feed says about a session (pure). */
import { formatDayLabel, formatDistance, formatDuration, formatTime } from '@/domain/dates';
import { sportLabel } from '@/domain/labels';
import type { AppNotification, FeedPost, FeedPostSession, FeedReactionInput, ISODate, ReactionPhoto, Sport, Sticker, UUID, WeekStanding } from '@/domain/types';
import { formatPace } from '@/domain/zones';

import { readDate, readNumber, readSport, readString } from './feedText';

export interface PostStat {
  label: string;
  value: string;
  unit?: string;
}

type Numbers = Pick<FeedPostSession, 'durationMin' | 'distanceM' | 'score'>;

/** Distance, pace (or speed) and time, plus the nota: at most four, in the order an athlete reads them. */
export function sessionStats(sport: Sport, { durationMin, distanceM, score }: Numbers): PostStat[] {
  const stats: PostStat[] = [];
  if (distanceM) {
    const [value = '', unit] = formatDistance(distanceM, sport).split(' ');
    stats.push({ label: 'Distancia', value, unit });
  }
  if (distanceM && durationMin) {
    if (sport === 'run') stats.push({ label: 'Ritmo', value: formatPace((durationMin * 60_000) / distanceM), unit: '/km' });
    if (sport === 'swim') stats.push({ label: 'Ritmo', value: formatPace((durationMin * 6_000) / distanceM), unit: '/100 m' });
    if (sport === 'bike') stats.push({ label: 'Velocidad', value: (distanceM / 1000 / (durationMin / 60)).toFixed(1).replace('.', ','), unit: 'km/h' });
  }
  if (durationMin) stats.push({ label: 'Tiempo', value: formatDuration(durationMin) });
  if (score !== null) stats.push({ label: 'Nota', value: String(Math.round(score)) });
  return stats;
}

export interface SessionPost {
  sport: Sport;
  title: string;
  /** «Ayer, 07:00». */
  when: string;
  numbers: Numbers;
  /** The shared track, from the post or from whoever recorded one. */
  route: string | null;
}

/** The session of a post, or null for news (a race, a quedada to come…). */
export function sessionOf(post: FeedPost, today: ISODate): SessionPost | null {
  if (post.type !== 'workout_completed' && post.type !== 'joint_completed') return null;
  const { payload } = post;
  const sport = readSport(payload) ?? 'other';
  const score = payload.score;
  const date = readDate(payload);
  return {
    sport,
    title: readString(payload, 'title') ?? sportLabel(sport),
    when: [date ? formatDayLabel(date, today) : '', formatTime(post.startTime)].filter(Boolean).join(', '),
    numbers: {
      durationMin: readNumber(payload, 'durationMin'),
      distanceM: readNumber(payload, 'distanceM'),
      score: typeof score === 'number' && score >= 0 && score <= 100 ? score : null,
    },
    route: post.route ?? post.sessions.find((s) => s.route)?.route ?? null,
  };
}

/** What I did, for the picture I share: after a quedada, my own numbers and track and not the plan's. */
export function mySessionOf(post: FeedPost, today: ISODate, myId: UUID | null): SessionPost | null {
  const session = sessionOf(post, today);
  const mine = post.sessions.find((s) => s.userId === myId);
  return session && mine ? { ...session, sport: mine.sport, numbers: mine, route: mine.route } : session;
}

/** Only what I did: a session of mine, or a quedada where mine is still in. */
export function canShare(post: Pick<FeedPost, 'type' | 'actor' | 'sessions'>, myId: UUID | null): boolean {
  if (myId === null) return false;
  return post.type === 'joint_completed' ? post.sessions.some((s) => s.userId === myId) : post.type === 'workout_completed' && post.actor.id === myId;
}

/** What tapping a sticker sends: my face for it when I have one; null when it takes off what I had. */
export function reactionFor(sticker: Sticker, faces: readonly ReactionPhoto[], mine: { sticker: Sticker; instant: boolean } | undefined): FeedReactionInput | null {
  if (mine && !mine.instant && mine.sticker === sticker) return null;
  const face = faces.find((f) => f.sticker === sticker);
  return face ? { photoId: face.id } : { sticker };
}

/** I may like and react unless the post is only mine; what I trained with others is theirs too. */
export function canRespond(post: Pick<FeedPost, 'type' | 'actor'>, myId: UUID | null): boolean {
  return myId !== null && (post.actor.id !== myId || post.type === 'joint_completed');
}

/** I took part: the post is about a session of mine. */
export function isMyPost(post: Pick<FeedPost, 'actor' | 'sessions'>, myId: UUID | null): boolean {
  return myId !== null && (post.actor.id === myId || post.sessions.some((s) => s.userId === myId));
}

/** Sessions done and due this week by everyone together; what an injury or illness stopped is not due. */
export function teamWeek(rows: readonly WeekStanding[], weekStart: ISODate): { done: number; due: number } {
  const week = rows.filter((r) => r.weekStart === weekStart);
  // One person alone is not a team.
  if (week.length < 2) return { done: 0, due: 0 };
  return week.reduce((sum, r) => ({ done: sum.done + r.completed, due: sum.due + Math.max(r.completed, r.planned - r.excused) }), { done: 0, due: 0 });
}

/** The newest session of whoever liked mine, unless I already like it: what «Devolver» likes. */
export function postToLikeBack(notification: Pick<AppNotification, 'type' | 'data'>, posts: readonly FeedPost[]): FeedPost | null {
  const { fromUserIds } = notification.data;
  if (notification.type !== 'kudos' || !Array.isArray(fromUserIds) || fromUserIds.length !== 1) return null;
  const newest = posts.find((p) => p.actor.id === fromUserIds[0] && p.type === 'workout_completed');
  return newest && !newest.social.liked ? newest : null;
}
