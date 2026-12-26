import type { DateRange, FriendWeekItem, JointSession, JointSessionDraft, JointSessionPatch, UserReportDraft, UUID } from '@/domain/types';

import { RepositoryError, type Repository } from '../../repository';
import { profileOf } from '../db';
import { maskFriendWeek } from '../friendWeek';
import { reportIn } from '../feedOps';
import { areFriends, cancelJoint, getJointFor, listJointFor, proposeJoint, respondJoint } from '../jointOps';
import {
  listFriendsFor,
  removeFriendship,
  blockIn,
  respondRequest,
  searchProfilesIn,
  sendRequest,
  feedActivityFor,
  weekStandingsFor,
} from '../socialOps';
import { endStreak, listStreaksFor, proposeStreak, respondStreak } from '../streakOps';
import { addComment, friendRacesFor, joinJoint, listCommentsFor, listOpenFor, updateJoint, updatedJointFor } from '../togetherOps';
import { assertFriendRange, assertReport } from '../validation';
import { requireMe, type DemoDeps } from './common';

type StreakMethod = 'listSharedStreaks' | 'proposeSharedStreak' | 'respondSharedStreak' | 'endSharedStreak';

type SocialMethods = Pick<
  Repository,
  | 'searchProfiles'
  | 'listFriends'
  | 'sendFriendRequest'
  | 'respondFriendRequest'
  | 'removeFriend'
  | 'blockUser'
  | 'reportUser'
  | 'getFriendWeek'
  | 'listJointSessions'
  | 'getJointSession'
  | 'proposeJointSession'
  | 'respondJointSession'
  | 'cancelJointSession'
  | 'updateJointSession'
  | 'listOpenJointSessions'
  | 'joinJointSession'
  | 'listJointComments'
  | 'addJointComment'
  | 'listFriendRaces'
  | 'getFeedActivity'
  | 'setWorkoutScore'
  | 'listWeekStandings'
  | StreakMethod
>;

/** Simulated friends: they accept quedada invites after `friendDelayMs`. */
function simulateInviteesAccept({ store, friendDelayMs }: DemoDeps, sessionId: UUID): void {
  store.later(friendDelayMs, async () => {
    await store.update((db, clock) => {
      const session = db.jointSessions.find((s) => s.id === sessionId);
      if (!session || session.status === 'cancelled') return { db, result: undefined };
      const pending = session.participants.filter((p) => p.status === 'invited' && p.userId !== db.meId);
      const next = pending.reduce((acc, p) => respondJoint(acc, sessionId, p.userId, true, clock), db);
      return { db: next, result: undefined };
    });
    store.emit(['joint_sessions', 'workouts', 'notifications', 'feed']);
  });
}

/** Simulated friends accept friend requests after `friendDelayMs`. */
function simulateRequestAccepted({ store, friendDelayMs }: DemoDeps, friendshipId: UUID): void {
  store.later(friendDelayMs, async () => {
    await store.update((db, clock) => {
      const f = db.friendships.find((x) => x.id === friendshipId);
      if (!f || f.status !== 'pending') return { db, result: undefined };
      return { db: respondRequest(db, f.addresseeId, friendshipId, true, clock), result: undefined };
    });
    store.emit(['friends', 'notifications', 'feed']);
  });
}

function friendMethods(
  deps: DemoDeps,
): Pick<Repository, 'searchProfiles' | 'listFriends' | 'sendFriendRequest' | 'respondFriendRequest' | 'removeFriend' | 'blockUser' | 'reportUser' | 'getFriendWeek'> {
  const { store } = deps;
  return {
    async searchProfiles(query: string) {
      const me = await requireMe(store);
      return searchProfilesIn(await store.read(), me, query);
    },
    async listFriends() {
      const me = await requireMe(store);
      return listFriendsFor(await store.read(), me);
    },
    async sendFriendRequest(username: string) {
      const me = await requireMe(store);
      const sent = await store.update((db, clock) => {
        const r = sendRequest(db, me, username, clock);
        return { db: r.db, result: r };
      });
      if (!sent.accepted) simulateRequestAccepted(deps, sent.friendshipId);
    },
    async respondFriendRequest(friendshipId: UUID, accept: boolean) {
      const me = await requireMe(store);
      await store.update((db, clock) => ({ db: respondRequest(db, me, friendshipId, accept, clock), result: undefined }));
    },
    async removeFriend(friendshipId: UUID) {
      const me = await requireMe(store);
      await store.update((db) => ({ db: removeFriendship(db, me, friendshipId), result: undefined }));
    },
    async blockUser(userId: UUID) {
      const me = await requireMe(store);
      await store.update((db, clock) => ({ db: blockIn(db, me, userId, clock), result: undefined }));
    },
    async reportUser(report: UserReportDraft) {
      const me = await requireMe(store);
      const draft = assertReport(report);
      // The demo has no moderator: validate like the server; a reported photo disappears at once.
      if (draft.userId === me) throw new RepositoryError('validation', 'No puedes denunciarte a ti mismo.');
      if (!profileOf(await store.read(), draft.userId)) throw new RepositoryError('not_found', 'No encontramos a esa persona.');
      await store.update((db) => ({ db: reportIn(db, draft), result: undefined }));
    },
    async getFriendWeek(friendId: UUID, range: DateRange): Promise<FriendWeekItem[]> {
      assertFriendRange(range);
      const me = await requireMe(store);
      const db = await store.read();
      const friend = profileOf(db, friendId);
      if (!friend || !areFriends(db, me, friendId)) {
        throw new RepositoryError('forbidden', 'Solo puedes ver el calendario de tus amigos.');
      }
      return maskFriendWeek({
        visibility: friend.visibility,
        range,
        workouts: db.workouts.filter((w) => w.userId === friendId),
        busyBlocks: db.busyBlocks.filter((b) => b.userId === friendId),
        lifeEvents: db.lifeEvents.filter((e) => e.userId === friendId),
      });
    },
  };
}

function jointMethods(
  deps: DemoDeps,
): Pick<Repository, 'listJointSessions' | 'getJointSession' | 'proposeJointSession' | 'respondJointSession' | 'cancelJointSession'> {
  const { store } = deps;
  return {
    async listJointSessions(range: DateRange) {
      const me = await requireMe(store);
      return listJointFor(await store.read(), me, range);
    },
    async getJointSession(id: UUID) {
      const me = await requireMe(store);
      return getJointFor(await store.read(), me, id);
    },
    async proposeJointSession(draft: JointSessionDraft): Promise<JointSession> {
      const me = await requireMe(store);
      const session = await store.update((db, clock) => {
        const r = proposeJoint(db, me, draft, clock);
        const created = getJointFor(r.db, me, r.sessionId);
        if (!created) throw new RepositoryError('unknown', 'No se ha podido crear la quedada.');
        return { db: r.db, result: created };
      });
      simulateInviteesAccept(deps, session.id);
      return session;
    },
    async respondJointSession(id: UUID, accept: boolean) {
      const me = await requireMe(store);
      await store.update((db, clock) => ({ db: respondJoint(db, id, me, accept, clock), result: undefined }));
    },
    async cancelJointSession(id: UUID) {
      const me = await requireMe(store);
      await store.update((db, clock) => ({ db: cancelJoint(db, id, me, clock), result: undefined }));
    },
  };
}

type TogetherMethods = Pick<
  Repository,
  'updateJointSession' | 'listOpenJointSessions' | 'joinJointSession' | 'listJointComments' | 'addJointComment' | 'listFriendRaces'
>;

/** Simulated friends answer a quedada comment after `friendDelayMs` (organizer of a session with Diego). */
function simulateReply({ store, friendDelayMs }: DemoDeps, sessionId: UUID): void {
  store.later(friendDelayMs, async () => {
    await store.update((db, clock) => {
      const session = db.jointSessions.find((s) => s.id === sessionId);
      const other = session?.participants.find((p) => p.userId !== db.meId && p.status === 'accepted');
      if (!session || !other || session.status === 'cancelled') return { db, result: undefined };
      return { db: addComment(db, other.userId, sessionId, '¡Perfecto, allí nos vemos! 💪', clock).db, result: undefined };
    });
    store.emit(['joint_sessions', 'notifications']);
  });
}

function togetherMethods(deps: DemoDeps): TogetherMethods {
  const { store } = deps;
  return {
    async updateJointSession(id: UUID, patch: JointSessionPatch): Promise<JointSession> {
      const me = await requireMe(store);
      return store.update((db, clock) => {
        const next = updateJoint(db, id, me, patch, clock);
        return { db: next, result: updatedJointFor(next, me, id) };
      });
    },
    async listOpenJointSessions(range: DateRange) {
      const me = await requireMe(store);
      const db = await store.read();
      return listOpenFor(db, me, range, store.clock().today);
    },
    async joinJointSession(id: UUID): Promise<JointSession> {
      const me = await requireMe(store);
      return store.update((db, clock) => {
        const next = joinJoint(db, id, me, clock);
        return { db: next, result: updatedJointFor(next, me, id) };
      });
    },
    async listJointComments(sessionId: UUID) {
      const me = await requireMe(store);
      return listCommentsFor(await store.read(), me, sessionId);
    },
    async addJointComment(sessionId: UUID, body: string) {
      const me = await requireMe(store);
      const comment = await store.update((db, clock) => {
        const r = addComment(db, me, sessionId, body, clock);
        return { db: r.db, result: r.comment };
      });
      const db = await store.read();
      const isFirstFromMe = db.jointComments.filter((c) => c.sessionId === sessionId && c.userId === me).length === 1;
      if (isFirstFromMe) simulateReply(deps, sessionId);
      return comment;
    },
    async listFriendRaces() {
      const me = await requireMe(store);
      return friendRacesFor(await store.read(), me, store.clock().today);
    },
  };
}

function feedMethods({ store }: DemoDeps): Pick<Repository, 'getFeedActivity' | 'setWorkoutScore' | 'listWeekStandings'> {
  return {
    async getFeedActivity(feedItemId) {
      const me = await requireMe(store);
      return feedActivityFor(await store.read(), me, feedItemId);
    },
    async setWorkoutScore(id, score) {
      const me = await requireMe(store);
      await store.update((db) => ({
        db: {
          ...db,
          workouts: db.workouts.map((w) =>
            w.id === id && w.userId === me && w.status === 'completed' ? { ...w, completed: { ...w.completed, score: Math.round(score) } } : w,
          ),
        },
        result: undefined,
      }));
    },
    async listWeekStandings(weekStart, weeks = 1) {
      const me = await requireMe(store);
      return weekStandingsFor(await store.read(), me, weekStart, weeks);
    },
  };
}

function streakMethods({ store, friendDelayMs }: DemoDeps): Pick<Repository, StreakMethod> {
  return {
    async listSharedStreaks() {
      const me = await requireMe(store);
      return listStreaksFor(await store.read(), me, store.clock().today);
    },
    async proposeSharedStreak(friendId) {
      const me = await requireMe(store);
      await store.update((db, clock) => ({ db: proposeStreak(db, me, friendId, clock), result: undefined }));
      // Simulated friends say yes.
      store.later(friendDelayMs, async () => {
        await store.update((db, clock) => {
          const asked = (db.streaks ?? []).find((s) => s.requesterId === me && s.addresseeId === friendId && !s.startedOn);
          return { db: asked ? respondStreak(db, friendId, asked.id, true, clock) : db, result: undefined };
        });
        store.emit(['friends', 'notifications']);
      });
    },
    async respondSharedStreak(id, accept) {
      const me = await requireMe(store);
      await store.update((db, clock) => ({ db: respondStreak(db, me, id, accept, clock), result: undefined }));
    },
    async endSharedStreak(id) {
      const me = await requireMe(store);
      await store.update((db) => ({ db: endStreak(db, me, id), result: undefined }));
    },
  };
}

export function socialDemo(deps: DemoDeps): SocialMethods {
  return { ...friendMethods(deps), ...jointMethods(deps), ...togetherMethods(deps), ...feedMethods(deps), ...streakMethods(deps) };
}
