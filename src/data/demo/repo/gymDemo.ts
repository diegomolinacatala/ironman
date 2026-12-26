/** Demo «Fuerza y movilidad»: the rules of 20261227000100_gym.sql, and friends who accept by themselves. */
import type { LiveSession, LiveStatus, MemberCard } from '@/domain/gym/live';
import type { ExerciseLogDraft } from '@/domain/gym/types';
import type { UUID, Workout } from '@/domain/types';

import { cleanExerciseLogs, cleanGymSettings, cleanLiveResults } from '../../gymInput';
import { RepositoryError, type Repository } from '../../repository';
import { profileOf, type DemoClock, type DemoDb, type DemoGymLive, type DemoGymMember } from '../db';
import { displayName, feedForCompletion, notify } from '../events';
import { areFriends } from '../jointOps';
import { inRange, notFound, requireMe, type DemoDeps } from './common';
import { draftToWorkout, patchWorkout } from './workoutsDemo';

type GymMethods = Pick<
  Repository,
  | 'getGymSettings'
  | 'saveGymSettings'
  | 'listExerciseLogs'
  | 'saveExerciseLogs'
  | 'createLive'
  | 'getLive'
  | 'listMyLives'
  | 'joinLive'
  | 'leaveLive'
  | 'putLive'
  | 'beatLive'
  | 'finishLive'
  | 'subscribeLive'
>;

const OVER_AFTER_MS = 12 * 60 * 60 * 1000;
const FORGET_AFTER_MS = 30 * 24 * 60 * 60 * 1000;
const GONE = 'Esta sesión ya no está disponible';
const OVER = 'Esta sesión ya ha terminado';

const stripOwner = <T extends { userId: UUID }>({ userId: _userId, ...rest }: T): Omit<T, 'userId'> => rest;
const ageOf = (live: DemoGymLive, now: string) => Date.parse(now) - Date.parse(live.createdAt);

function statusOf(live: DemoGymLive, now: string): LiveStatus {
  if (ageOf(live, now) < OVER_AFTER_MS) return live.status;
  return live.status === 'lobby' ? 'cancelled' : live.status === 'live' ? 'done' : live.status;
}

const isOpen = (status: LiveStatus) => status === 'lobby' || status === 'live';

/** The session and my place in it; nothing once the friendship with the host is over. */
function mine(db: DemoDb, id: UUID, me: UUID): { live: DemoGymLive; member: DemoGymMember } | null {
  const live = db.gymLives?.find((l) => l.id === id);
  const member = live?.members.find((m) => m.userId === me);
  return live && member && (live.hostId === me || areFriends(db, live.hostId, me)) ? { live, member } : null;
}

function joined(db: DemoDb, id: UUID, me: UUID): DemoGymLive {
  const found = mine(db, id, me);
  if (found?.member.status !== 'joined') throw notFound(GONE);
  return found.live;
}

/** The host, who has come in by when they did, and the rest by name. */
const inOrder = (db: DemoDb, { hostId, members }: DemoGymLive): DemoGymMember[] =>
  [...members].sort(
    (a, b) =>
      Number(b.userId === hostId) - Number(a.userId === hostId) ||
      (a.joinedAt ?? '9').localeCompare(b.joinedAt ?? '9') ||
      displayName(db, a.userId).localeCompare(displayName(db, b.userId)),
  );

function viewOf(db: DemoDb, id: UUID, me: UUID, now: string): LiveSession | null {
  const found = mine(db, id, me);
  if (!found || (found.member.status !== 'joined' && found.member.status !== 'invited')) return null;
  const { startedAt: _startedAt, members: _members, ...live } = found.live;
  const inside = found.member.status === 'joined';
  return {
    ...live,
    status: statusOf(found.live, now),
    plan: inside ? live.plan : null,
    state: inside ? live.state : null,
    myWorkoutId: found.member.workoutId,
    members: inOrder(db, found.live)
      .filter((m) => m.userId === live.hostId || areFriends(db, live.hostId, m.userId))
      .map(({ workoutId: _workoutId, finishedSelf: _finishedSelf, joinedAt: _joinedAt, ...m }) => ({
        ...m,
        card: inside ? m.card : null,
        displayName: displayName(db, m.userId),
        avatarUrl: profileOf(db, m.userId)?.avatarUrl ?? null,
      })),
  };
}

function view(db: DemoDb, id: UUID, me: UUID, now: string): LiveSession {
  const live = viewOf(db, id, me, now);
  if (!live) throw notFound(GONE);
  return live;
}

/** The host is done with it: one that had started is not cancelled, the others may still have their part to save. */
const over = (live: DemoGymLive): DemoGymLive => ({ ...live, status: live.startedAt ? 'done' : 'cancelled', version: live.version + 1 });
const withLive = (db: DemoDb, live: DemoGymLive): DemoDb => ({ ...db, gymLives: (db.gymLives ?? []).map((l) => (l.id === live.id ? live : l)) });
const withMember = (live: DemoGymLive, userId: UUID, patch: Partial<DemoGymMember>): DemoGymLive => ({
  ...live,
  members: live.members.map((m) => (m.userId === userId ? { ...m, ...patch } : m)),
});

function checkWorkout(db: DemoDb, me: UUID, workoutId: UUID | null): void {
  if (workoutId === null) return;
  const w = db.workouts.find((x) => x.id === workoutId && x.userId === me);
  if (!w || w.status === 'completed' || (w.sport !== 'strength' && w.sport !== 'mobility')) throw notFound('Ese entreno ya no está pendiente');
}

function putLogs(db: DemoDb, userId: UUID, logs: readonly ExerciseLogDraft[], replace: boolean, clock: DemoClock): DemoDb {
  let all = db.exerciseLogs ?? [];
  for (const log of logs) {
    const old = all.find((l) => l.userId === userId && l.sessionId === log.sessionId && l.exerciseId === log.exerciseId);
    if (old && !replace) continue;
    const workoutId = db.workouts.some((w) => w.id === log.workoutId && w.userId === userId) ? log.workoutId : null;
    all = [...all.filter((l) => l !== old), { ...log, workoutId, userId, id: old?.id ?? clock.newId(), createdAt: old?.createdAt ?? clock.now }];
  }
  return { ...db, exerciseLogs: all };
}

/** Marks their planned session as done, or creates it done. */
function completeGym(
  db: DemoDb,
  member: DemoGymMember,
  sport: 'strength' | 'mobility',
  completed: NonNullable<Workout['completed']>,
  self: boolean,
  clock: DemoClock,
): { db: DemoDb; workoutId: UUID } {
  const { userId } = member;
  const planned = db.workouts.find((w) => w.id === member.workoutId && w.userId === userId);
  if (!planned) {
    const title = sport === 'mobility' ? 'Movilidad' : 'Fuerza';
    const intensity = sport === 'mobility' ? 'recovery' : 'endurance';
    const draft = { date: clock.today, sport, title, durationMin: completed.durationMin ?? 0, intensity } as const;
    const workout: Workout = { ...draftToWorkout(draft, userId, clock), status: 'completed', completed };
    return { db: feedForCompletion({ ...db, workouts: [...db.workouts, workout] }, workout, clock), workoutId: workout.id };
  }
  if (planned.status === 'completed' && !self) return { db, workoutId: planned.id };
  const { source: _source, completedAt: _completedAt, durationMin: _durationMin, ...subjective } = completed;
  const watch = planned.status === 'completed' && (planned.completed?.source ?? 'manual') !== 'manual';
  const data = planned.status === 'completed' ? { ...planned.completed, ...(watch ? subjective : completed) } : completed;
  return { db: patchWorkout(db, userId, planned.id, { status: 'completed', completed: data }, clock).db, workoutId: planned.id };
}

/** A friend's card: trains at the same place, looks at Diego's phone. */
function friendCard(db: DemoDb, userId: UUID): MemberCard {
  const level = { beginner: 1, intermediate: 2, advanced: 3 } as const;
  return {
    name: displayName(db, userId).split(' ')[0] ?? '',
    look: JSON.stringify({ name: 'Marta', body: 'woman', skin: 2, hair: 'ponytail', hairColor: 0 }),
    tone: 'friend',
    goal: 'muscle',
    level: level[profileOf(db, userId)?.level ?? 'intermediate'],
    figure: 'man',
    excluded: [],
    kg: {},
  };
}

export function gymDemo({ store, friendDelayMs }: DemoDeps): GymMethods {
  function simulateFriendsJoin(id: UUID): void {
    store.later(friendDelayMs, async () => {
      await store.update((db, clock) => {
        const live = db.gymLives?.find((l) => l.id === id);
        if (live?.status !== 'lobby') return { db, result: undefined };
        const members = live.members.map((m) =>
          m.status === 'invited' ? { ...m, status: 'joined' as const, card: friendCard(db, m.userId), seenAt: Date.parse(clock.now), joinedAt: clock.now } : m,
        );
        const came = live.members.filter((m) => m.status === 'invited').length;
        return { db: withLive(db, { ...live, members, version: live.version + came }), result: undefined };
      });
      store.emit(['gym']);
    });
  }

  return {
    async getGymSettings() {
      const me = await requireMe(store);
      const found = (await store.read()).gymSettings?.find((s) => s.userId === me);
      return found ? stripOwner(found) : null;
    },

    async saveGymSettings(settings) {
      const clean = cleanGymSettings(settings);
      const me = await requireMe(store);
      return store.update((db) => ({
        db: { ...db, gymSettings: [...(db.gymSettings ?? []).filter((s) => s.userId !== me), { ...clean, userId: me }] },
        result: clean,
      }));
    },

    async listExerciseLogs(range) {
      const me = await requireMe(store);
      return ((await store.read()).exerciseLogs ?? [])
        .filter((l) => l.userId === me && (!range || inRange(l.date, range)))
        .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
        .map(stripOwner);
    },

    async saveExerciseLogs(logs) {
      const clean = cleanExerciseLogs(logs);
      const me = await requireMe(store);
      await store.update((db, clock) => ({ db: putLogs(db, me, clean, true, clock), result: undefined }));
    },

    async createLive({ friendIds, sameRoom, card, workoutId = null }) {
      const me = await requireMe(store);
      const created = await store.update((db, clock) => {
        if (friendIds.length < 1 || friendIds.length > 3 || new Set(friendIds).size !== friendIds.length) {
          throw new RepositoryError('validation', 'Elige entre 1 y 3 amigos');
        }
        if (friendIds.some((f) => !areFriends(db, me, f))) throw new RepositoryError('forbidden', 'Solo puedes invitar a tus amigos');
        checkWorkout(db, me, workoutId);
        const member = (userId: UUID): DemoGymMember => ({
          userId, status: 'invited', card: null, phone: false, seenAt: null, joinedAt: null, finishedAt: null, workoutId: null, finishedSelf: false,
        });
        const live: DemoGymLive = {
          id: clock.newId(), hostId: me, status: 'lobby', sameRoom, plan: null, state: null, version: 1, createdAt: clock.now, startedAt: null,
          members: [{ ...member(me), status: 'joined', card, workoutId, seenAt: Date.parse(clock.now), joinedAt: clock.now }, ...friendIds.map(member)],
        };
        const kept = (db.gymLives ?? [])
          .filter((l) => ageOf(l, clock.now) < FORGET_AFTER_MS)
          .map((l) => (l.hostId === me && isOpen(l.status) ? { ...over(l), members: l.members.map((m) => ({ ...m, card: null })) } : l));
        const next = friendIds.reduce<DemoDb>(
          (acc, f) =>
            notify(acc, f, {
              type: 'gym_invite',
              title: `${displayName(acc, me)} te invita a entrenar`,
              body: 'Fuerza y movilidad a la vez, con vuestros coaches.',
              data: { url: `/gym/live/${live.id}`, gymLiveId: live.id, fromUserId: me },
            }, clock),
          { ...db, gymLives: [...kept, live] },
        );
        return { db: next, result: view(next, live.id, me, clock.now) };
      });
      simulateFriendsJoin(created.id);
      return created;
    },

    async getLive(id) {
      const me = await requireMe(store);
      return viewOf(await store.read(), id, me, store.clock().now);
    },

    async listMyLives() {
      const me = await requireMe(store);
      const db = await store.read();
      return (db.gymLives ?? [])
        .flatMap((l) => {
          const live = l.members.some((m) => m.userId === me && m.finishedAt === null) ? viewOf(db, l.id, me, store.clock().now) : null;
          const invited = live?.members.find((m) => m.userId === me)?.status === 'invited';
          return live && isOpen(live.status) && !(invited && live.status === 'live') ? [live] : [];
        })
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    },

    async joinLive(id, card, workoutId = null) {
      const me = await requireMe(store);
      const result = await store.update((db, clock) => {
        const found = mine(db, id, me);
        if (!found || found.member.status === 'declined') throw notFound(GONE);
        const status = statusOf(found.live, clock.now);
        if (!isOpen(status)) throw new RepositoryError('conflict', OVER);
        if (status === 'live' && found.member.status === 'invited') throw new RepositoryError('conflict', 'Ya han empezado sin ti');
        checkWorkout(db, me, workoutId);
        const joinedAt = found.member.status === 'joined' ? found.member.joinedAt : clock.now;
        const patch = { status: 'joined' as const, card, workoutId: workoutId ?? found.member.workoutId, seenAt: Date.parse(clock.now), joinedAt };
        // A start prepared without them no longer fits.
        const version = found.live.version + (found.member.status === 'joined' ? 0 : 1);
        const next = withLive(db, { ...withMember(found.live, me, patch), version });
        return { db: next, result: view(next, id, me, clock.now) };
      });
      store.emit(['gym']);
      return result;
    },

    async leaveLive(id) {
      const me = await requireMe(store);
      await store.update((db) => {
        const found = mine(db, id, me);
        if (!found) throw notFound(GONE);
        const { live, member } = found;
        if (live.hostId === me) {
          return { db: withLive(db, withMember(isOpen(live.status) ? over(live) : live, me, { card: null, phone: false })), result: undefined };
        }
        if (member.status !== 'invited' && member.status !== 'joined') return { db, result: undefined };
        const patch = { status: member.status === 'invited' ? ('declined' as const) : ('left' as const), card: null, phone: false };
        return { db: withLive(db, withMember(live, me, patch)), result: undefined };
      });
      store.emit(['gym']);
    },

    async putLive(id, version, patch) {
      const me = await requireMe(store);
      const next = await store.update((db, clock) => {
        const live = joined(db, id, me);
        const { state: _state, ...hostOnly } = patch;
        if (live.hostId !== me && Object.keys(hostOnly).length > 0) {
          throw new RepositoryError('forbidden', 'Solo quien ha creado la sesión puede cambiarla');
        }
        if (!isOpen(statusOf(live, clock.now))) throw new RepositoryError('conflict', OVER);
        if (version !== live.version) throw new RepositoryError('conflict', 'La sesión ha cambiado');
        const status = patch.status ?? live.status;
        const allowed = status === live.status || status === 'cancelled' || (live.status === 'lobby' && status === 'live') || (live.status === 'live' && status === 'done');
        if (!allowed) throw new RepositoryError('validation', 'Cambio de estado no válido');
        const startedAt = live.startedAt ?? (status === 'live' ? clock.now : null);
        return { db: withLive(db, { ...live, ...patch, status, startedAt, version: version + 1 }), result: version + 1 };
      });
      store.emit(['gym']);
      return next;
    },

    async beatLive(id, phone) {
      const me = await requireMe(store);
      return store.update((db, clock) => {
        const now = Date.parse(clock.now);
        const live = withMember(joined(db, id, me), me, { seenAt: now, phone });
        const members = live.members.filter((m) => m.status === 'joined').map((m) => ({ userId: m.userId, phone: m.phone, seenAt: m.seenAt }));
        return { db: withLive(db, live), result: { now, version: live.version, status: statusOf(live, clock.now), members } };
      });
    },

    async finishLive(id, results) {
      const clean = cleanLiveResults(results);
      const me = await requireMe(store);
      const saved = await store.update((db, clock) => {
        // Saved, then left: the answer was lost and it is asked again.
        const { status, finishedSelf } = mine(db, id, me)?.member ?? {};
        if (finishedSelf && status !== 'joined') return { db, result: null };
        const live = joined(db, id, me);
        if (!live.startedAt) throw new RepositoryError('conflict', 'Esta sesión no ha empezado');
        let next = db;
        let after = live;
        for (const result of clean) {
          const self = result.userId === me;
          const member = after.members.find((m) => m.userId === result.userId);
          if (!self && live.hostId !== me) throw new RepositoryError('forbidden', 'No puedes guardar el entreno de otra persona');
          if (!member || (!self && !areFriends(db, me, result.userId)) || member.status !== 'joined' || member.finishedSelf || (member.finishedAt && !self)) continue;
          const { notes, ...felt } = result.completed;
          const completed = {
            source: 'manual' as const, completedAt: clock.now, durationMin: result.durationMin, ...felt, ...(self && notes ? { notes } : {}),
          };
          const done = completeGym(next, member, result.sport, completed, self, clock);
          const logs = result.logs.map((log) => ({ ...log, sessionId: id, workoutId: done.workoutId, date: clock.today }));
          next = putLogs(done.db, member.userId, logs, self, clock);
          after = withMember(after, member.userId, { finishedAt: member.finishedAt ?? clock.now, finishedSelf: self, workoutId: done.workoutId });
        }
        if (after.status === 'live' && after.members.every((m) => m.status !== 'joined' || m.finishedAt)) {
          after = { ...after, status: 'done', version: after.version + 1 };
        }
        next = withLive(next, after);
        return { db: next, result: viewOf(next, id, me, clock.now) };
      });
      store.emit(['gym', 'workouts', 'feed']);
      return saved;
    },

    subscribeLive: (_id, onChange) =>
      store.subscribe((topic) => {
        if (topic === 'gym') onChange();
      }),
  };
}
