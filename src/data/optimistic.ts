/**
 * What each quick action does to the lists already on screen, before the server answers (rule 7,
 * docs/DESIGN.md §10). Pure: `queries.ts` applies these to the cache, and puts the old data back
 * when the server says no.
 *
 * They copy the visible effect of the RPCs, not their side effects (notifications, linked
 * workouts): the refetch that follows every action brings the rest.
 */
import type {
  AppNotification,
  DateRange,
  FeedItem,
  Friend,
  ISODateTime,
  JointComment,
  JointSession,
  NutritionDraft,
  NutritionLog,
  Sticker,
  UUID,
  Workout,
  WorkoutPatch,
} from '@/domain/types';

const PENDING_PREFIX = 'pending-';

let pendingCount = 0;

/** Id of something the server has not stored yet. */
export function pendingId(): UUID {
  pendingCount += 1;
  return `${PENDING_PREFIX}${pendingCount}`;
}

/** True while the item only exists on this phone («Enviando…»; it cannot be edited yet). */
export function isPendingId(id: UUID): boolean {
  return id.startsWith(PENDING_PREFIX);
}

interface Identified {
  id: UUID;
}

/** Without the item; the same list when it was not there, so nothing is written for nothing. */
export function removeById<T extends Identified>(list: readonly T[], id: UUID): readonly T[] {
  return list.some((item) => item.id === id) ? list.filter((item) => item.id !== id) : list;
}

function patchById<T extends Identified>(list: readonly T[], id: UUID, patch: (item: T) => T): readonly T[] {
  return list.some((item) => item.id === id) ? list.map((item) => (item.id === id ? patch(item) : item)) : list;
}

// ---------------------------------------------------------------------------
// Juntos
// ---------------------------------------------------------------------------

function countSticker(reactions: FeedItem['reactions'], sticker: Sticker, by: 1 | -1): FeedItem['reactions'] {
  const count = (reactions[sticker] ?? 0) + by;
  const { [sticker]: _old, ...rest } = reactions;
  return count > 0 ? { ...rest, [sticker]: count } : rest;
}

/** One sticker per person: a new one replaces mine, the same one (or null) takes it back. */
export function reactToFeed(items: readonly FeedItem[], id: UUID, sticker: Sticker | null): readonly FeedItem[] {
  return patchById(items, id, (item) => {
    const next = sticker === item.mySticker ? null : sticker;
    const without = item.mySticker ? countSticker(item.reactions, item.mySticker, -1) : item.reactions;
    const reactions = next ? countSticker(without, next, 1) : without;
    const kudosCount = item.kudosCount - (item.mySticker ? 1 : 0) + (next ? 1 : 0);
    return { ...item, reactions, kudosCount: Math.max(0, kudosCount), hasKudoed: next !== null, mySticker: next };
  });
}

export interface PendingCommentInput {
  id: UUID;
  sessionId: UUID;
  userId: UUID;
  displayName: string;
  body: string;
  now: ISODateTime;
}

export function addComment(comments: readonly JointComment[], { now, ...comment }: PendingCommentInput): JointComment[] {
  return [...comments, { ...comment, createdAt: now }];
}

/** Accepted: a friend at once. Declined: the request is gone. */
export function respondFriend(friends: readonly Friend[], friendshipId: UUID, accept: boolean): Friend[] {
  if (!accept) return removeFriendship(friends, friendshipId);
  return friends.map((f) => (f.friendshipId === friendshipId ? { ...f, status: 'accepted', direction: 'mutual' } : f));
}

export function removeFriendship(friends: readonly Friend[], friendshipId: UUID): Friend[] {
  return friends.filter((f) => f.friendshipId !== friendshipId);
}

/** My answer on the quedada. Its status is the server's business (it depends on everyone). */
export function respondJointSession(session: JointSession, userId: UUID, accept: boolean): JointSession {
  return {
    ...session,
    participants: session.participants.map((p) => (p.userId === userId ? { ...p, status: accept ? 'accepted' : 'declined' } : p)),
  };
}

export function markRead(list: readonly AppNotification[], ids: readonly UUID[] | 'all', now: ISODateTime): AppNotification[] {
  return list.map((n) => (n.readAt === null && (ids === 'all' || ids.includes(n.id)) ? { ...n, readAt: now } : n));
}

// ---------------------------------------------------------------------------
// Plan
// ---------------------------------------------------------------------------

/** The session everywhere it is shown, with `change` applied. */
export function changeWorkout(list: readonly Workout[], id: UUID, change: (w: Workout) => Workout): readonly Workout[] {
  return patchById(list, id, change);
}

/**
 * A moved or edited session in the list of `range`: it leaves the days it is no longer in, and
 * enters this list when its new day belongs here.
 */
export function placeWorkout(list: readonly Workout[], moved: Workout, range: DateRange): readonly Workout[] {
  const isHere = moved.date >= range.from && moved.date <= range.to;
  if (!isHere) return removeById(list, moved.id);
  return list.some((w) => w.id === moved.id) ? changeWorkout(list, moved.id, () => moved) : [...list, moved];
}

export function patchedWorkout(workout: Workout, patch: WorkoutPatch): Workout {
  return { ...workout, ...patch } as Workout;
}

export function skippedWorkout(workout: Workout): Workout {
  return { ...workout, status: 'skipped' };
}

export function reopenedWorkout(workout: Workout): Workout {
  return { ...workout, status: 'planned', completed: null };
}

// ---------------------------------------------------------------------------
// Nutrición
// ---------------------------------------------------------------------------

export function pendingNutrition(draft: NutritionDraft, id: UUID, userId: UUID, now: ISODateTime): NutritionLog {
  return {
    id,
    userId,
    date: draft.date,
    meal: draft.meal,
    description: draft.description,
    kcal: draft.kcal ?? null,
    carbsG: draft.carbsG ?? null,
    proteinG: draft.proteinG ?? null,
    fatG: draft.fatG ?? null,
    createdAt: now,
  };
}
