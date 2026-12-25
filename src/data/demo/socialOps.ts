/**
 * Friends, profile search and feed in the demo DB — pure functions mirroring
 * the social RPCs (`send_friend_request`, `list_friends`, `list_feed`…).
 */
import { addDays, startOfWeek } from '@/domain/dates';
import { isUnplanned } from '@/domain/load';
import { workoutScore } from '@/domain/score';
import type { FeedActivity, Friend, ISODate, Profile, PublicProfile, UUID, WeekStanding, Workout } from '@/domain/types';

import { RepositoryError } from '../repository';
import { profileOf, type DemoClock, type DemoDb, type DemoFriendship } from './db';
import { DEMO_ROUTE_CASA_DE_CAMPO, DEMO_ROUTE_PARDO, DEMO_ROUTE_RIO } from './demoMedia';
import { displayName, notify } from './events';
import { demoDetailFor } from './streams';

export function toPublicProfile(p: Profile): PublicProfile {
  return { id: p.id, username: p.username, displayName: p.displayName, avatarUrl: p.avatarUrl, sports: p.sports };
}

function normalize(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

export function searchProfilesIn(db: DemoDb, me: UUID, query: string): PublicProfile[] {
  const q = normalize(query.trim().replace(/^@/, ''));
  if (q.length < 2) return [];
  return db.profiles
    .filter((p) => p.id !== me && !isBlocked(db, p.id, me) && (normalize(p.username).includes(q) || normalize(p.displayName).includes(q)))
    .slice(0, 20)
    .map(toPublicProfile);
}

function otherParty(f: DemoFriendship, me: UUID): UUID {
  return f.requesterId === me ? f.addresseeId : f.requesterId;
}

export function friendshipBetween(db: DemoDb, a: UUID, b: UUID): DemoFriendship | null {
  return (
    db.friendships.find(
      (f) => (f.requesterId === a && f.addresseeId === b) || (f.requesterId === b && f.addresseeId === a),
    ) ?? null
  );
}

/** Mirrors `private.is_blocked`: either side blocked the other. */
export function isBlocked(db: DemoDb, a: UUID, b: UUID): boolean {
  return friendshipBetween(db, a, b)?.status === 'blocked';
}

export function listFriendsFor(db: DemoDb, me: UUID): Friend[] {
  return db.friendships
    .filter((f) => (f.requesterId === me || f.addresseeId === me) && (f.status === 'accepted' || f.status === 'pending'))
    .flatMap((f) => {
      const profile = profileOf(db, otherParty(f, me));
      if (!profile) return [];
      const direction: Friend['direction'] =
        f.status === 'accepted' ? 'mutual' : f.requesterId === me ? 'outgoing' : 'incoming';
      const visibility = f.status === 'accepted' ? profile.visibility : null;
      return [
        { friendshipId: f.id, profile: toPublicProfile(profile), status: f.status, direction, visibility, createdAt: f.createdAt },
      ];
    })
    .sort((a, b) => a.profile.displayName.localeCompare(b.profile.displayName, 'es'));
}

function accept(db: DemoDb, f: DemoFriendship, clock: DemoClock): DemoDb {
  const updated: DemoFriendship = { ...f, status: 'accepted', respondedAt: clock.now };
  const next = { ...db, friendships: db.friendships.map((x) => (x.id === f.id ? updated : x)) };
  return notify(next, f.requesterId, {
    type: 'friend_accepted',
    title: `${displayName(db, f.addresseeId)} ha aceptado tu solicitud`,
    body: 'Ya podéis ver vuestros calendarios y quedar para entrenar.',
    data: { url: `/friends/${f.addresseeId}`, friendshipId: f.id, friendId: f.addresseeId },
  }, clock);
}

export function sendRequest(
  db: DemoDb,
  me: UUID,
  username: string,
  clock: DemoClock,
): { db: DemoDb; friendshipId: UUID; targetId: UUID; accepted: boolean } {
  const clean = username.trim().replace(/^@/, '').toLowerCase();
  const target = db.profiles.find((p) => p.username === clean);
  if (!target) throw new RepositoryError('not_found', `No existe ningún usuario @${clean}.`);
  if (target.id === me) throw new RepositoryError('validation', 'No puedes enviarte una solicitud a ti mismo.');
  const existing = friendshipBetween(db, me, target.id);
  if (existing?.status === 'accepted') throw new RepositoryError('conflict', `Ya eres amigo de ${target.displayName}.`);
  if (existing?.status === 'pending' && existing.addresseeId === me) {
    return { db: accept(db, existing, clock), friendshipId: existing.id, targetId: target.id, accepted: true };
  }
  if (existing?.status === 'pending') throw new RepositoryError('conflict', 'Ya le has enviado una solicitud.');
  const friendship: DemoFriendship = {
    id: clock.newId(),
    requesterId: me,
    addresseeId: target.id,
    status: 'pending',
    createdAt: clock.now,
    respondedAt: null,
  };
  const others = db.friendships.filter((f) => f.id !== existing?.id);
  const sender = profileOf(db, me);
  const next = notify({ ...db, friendships: [...others, friendship] }, target.id, {
    type: 'friend_request',
    title: 'Nueva solicitud de amistad',
    body: `${sender?.displayName ?? 'Alguien'} (@${sender?.username ?? ''}) quiere entrenar contigo.`,
    data: { url: '/together', friendshipId: friendship.id, fromUserId: me },
  }, clock);
  return { db: next, friendshipId: friendship.id, targetId: target.id, accepted: false };
}

export function respondRequest(db: DemoDb, me: UUID, friendshipId: UUID, acceptIt: boolean, clock: DemoClock): DemoDb {
  const f = db.friendships.find((x) => x.id === friendshipId);
  if (!f) throw new RepositoryError('not_found', 'Esa solicitud ya no existe.');
  if (f.addresseeId !== me) throw new RepositoryError('forbidden', 'Solo quien recibe la solicitud puede responderla.');
  if (f.status !== 'pending') return db;
  if (acceptIt) return accept(db, f, clock);
  const declined: DemoFriendship = { ...f, status: 'declined', respondedAt: clock.now };
  return { ...db, friendships: db.friendships.map((x) => (x.id === f.id ? declined : x)) };
}

/** Mirrors `block_user`: the pair's row becomes 'blocked', owned by the blocker. */
export function blockIn(db: DemoDb, me: UUID, userId: UUID, clock: DemoClock): DemoDb {
  if (userId === me) throw new RepositoryError('validation', 'No puedes bloquearte a ti mismo.');
  if (!profileOf(db, userId)) throw new RepositoryError('not_found', 'No encontramos a esa persona.');
  const existing = friendshipBetween(db, me, userId);
  // Already blocked by either side: never hand the block (and the right to lift it) over.
  if (existing?.status === 'blocked') return db;
  const blocked: DemoFriendship = {
    id: existing?.id ?? clock.newId(),
    requesterId: me,
    addresseeId: userId,
    status: 'blocked',
    createdAt: existing?.createdAt ?? clock.now,
    respondedAt: clock.now,
  };
  return { ...db, friendships: [...db.friendships.filter((f) => f.id !== existing?.id), blocked] };
}

export function removeFriendship(db: DemoDb, me: UUID, friendshipId: UUID): DemoDb {
  const f = db.friendships.find((x) => x.id === friendshipId);
  if (!f) return db;
  if (f.requesterId !== me && f.addresseeId !== me) throw new RepositoryError('forbidden', 'No puedes borrar esta amistad.');
  return { ...db, friendships: db.friendships.filter((x) => x.id !== friendshipId) };
}

/** Me + accepted friends whose visibility is not 'busy' (mirrors `list_feed`). */
export function visibleActors(db: DemoDb, me: UUID): Set<UUID> {
  const friends = db.friendships
    .filter((f) => f.status === 'accepted' && (f.requesterId === me || f.addresseeId === me))
    .map((f) => otherParty(f, me))
    .filter((id) => profileOf(db, id)?.visibility !== 'busy');
  return new Set([me, ...friends]);
}

/** Friends with 'summary' visibility never expose titles/names in the feed. */
export function maskedPayload(payload: Record<string, unknown>, actor: Profile, me: UUID): Record<string, unknown> {
  if (actor.id === me || actor.visibility !== 'summary') return payload;
  return Object.fromEntries(Object.entries(payload).filter(([key]) => key !== 'title' && key !== 'name'));
}

/** The stored nota, or (demo only: every athlete's data is on the device) the computed one. */
export function demoScore(db: DemoDb, w: Workout): number | null {
  if (w.status !== 'completed') return null;
  const stored = w.completed?.score;
  if (typeof stored === 'number' && stored >= 0 && stored <= 100) return Math.round(stored);
  return workoutScore(w, profileOf(db, w.userId)?.thresholds ?? null);
}

/** The nota is read live from the workout, like `private.feed_payload`. */
export function withScore(db: DemoDb, type: string, payload: Record<string, unknown>): Record<string, unknown> {
  if (type !== 'workout_completed') return payload;
  const workout = db.workouts.find((w) => w.id === payload.workoutId);
  const score = workout ? demoScore(db, workout) : null;
  return score !== null ? { ...payload, score } : payload;
}

const DEMO_ROUTE =
  'wj}oF|saAeJjDyGrGwCxGcErR}IzLeBxEU~DRlF~EtYr@nI]tHqD`MxAnODtFq@~FuBvFuLbNxAjHoAnPFjElAvCzChBzUvCpF`BhRhRnM`HxPtCxOq@pH`DrDf@bAm@@kBgFeS{@mIXqFrCgLb@sEyAu[EuLzBwUfKq`@pAmIDwGwAqZnAw_@KyIqB}GsFaEgYwDcO}EgIy@';
/** The same loop without its first and last 200 m, as `workout_routes.shared_polyline`. */
const DEMO_ROUTE_SHARED =
  'qu}oF`yaAgEfD{CrEkBjFkDxPmJrMaBjFFxKzEfYr@nI]tHqD`MxAnODtFq@~FuBvFuLbNxAbHoAbQJpEnAlC~CdBpUrCfFzA~RxRbMvGxPtCxOq@pH`DrDf@bAm@@kBgFeS{@mIXqFrCgLb@sE{Ai\\AwLxBaUfKq`@pAmIDwGwAqZnAw_@G}HgBeHuE_EmGaB}RsBmMkE';

/** Demo stand-in for `workout_routes`: every completed run or ride was outdoors; runs take turns on three loops. */
export function demoRouteFor(w: Workout, mine: boolean): string | null {
  if (w.status !== 'completed' || (w.sport !== 'run' && w.sport !== 'bike')) return null;
  if (w.sport === 'bike') return DEMO_ROUTE_PARDO;
  const other = [null, DEMO_ROUTE_RIO, DEMO_ROUTE_CASA_DE_CAMPO][Number(w.date.slice(8)) % 3];
  return other ?? (mine ? DEMO_ROUTE : DEMO_ROUTE_SHARED);
}

/** Mirrors `get_feed_activity`: full numbers for me or a 'full' friend, the feed's own for 'summary'. */
export function feedActivityFor(db: DemoDb, me: UUID, eventId: UUID): FeedActivity | null {
  const event = db.feed.find((e) => e.id === eventId && e.type === 'workout_completed');
  const actor = event ? profileOf(db, event.actorId) : null;
  const w = db.workouts.find((x) => x.id === event?.payload.workoutId && x.status === 'completed');
  if (!event || !actor || !w || !visibleActors(db, me).has(actor.id)) return null;
  const full = actor.id === me || actor.visibility === 'full';
  const { notes: _notes, source: _source, externalId: _externalId, completedAt: _completedAt, analyzedAt: _analyzedAt, streamsAt: _streamsAt, ...numbers } = w.completed ?? {};
  const score = demoScore(db, w);
  const { avgHr, maxHr, decouplingPct, hrDriftBpm, ...rest } = numbers;
  const heart = actor.id === me || actor.shareHeartRate === true ? Object.fromEntries(Object.entries({ avgHr, maxHr, decouplingPct, hrDriftBpm }).filter(([, v]) => v !== undefined)) : {};
  const all = { ...rest, ...heart, ...(score !== null ? { score } : {}) };
  const detail = full ? demoDetailFor(db, w, actor.id === me) : null;
  return {
    eventId,
    actorId: actor.id,
    displayName: actor.displayName,
    sport: w.sport,
    date: w.date,
    title: full ? w.title : null,
    startTime: full ? w.startTime : null,
    intensity: full ? w.intensity : null,
    plannedMin: full && !isUnplanned(w) ? w.durationMin : null,
    route: full ? demoRouteFor(w, actor.id === me) : null,
    ...(detail ? { detail: { ...detail, sameRoute: [] } } : {}),
    completed: full ? all : { ...(all.durationMin !== undefined ? { durationMin: all.durationMin } : {}), ...(all.distanceM !== undefined ? { distanceM: all.distanceM } : {}), ...(all.score !== undefined ? { score: all.score } : {}) },
  };
}

/** Mirrors `week_standings`: me + friends who are not 'busy', `weeks` weeks ending at `weekStart`. A friend's days off never show. */
export function weekStandingsFor(db: DemoDb, me: UUID, weekStart: ISODate, weeks: number): WeekStanding[] {
  const last = startOfWeek(weekStart);
  const starts = Array.from({ length: Math.max(1, Math.min(weeks, 26)) }, (_, i) => addDays(last, -7 * i));
  return starts.flatMap((start) =>
    [...visibleActors(db, me)].flatMap((id) => {
      const profile = profileOf(db, id);
      if (!profile) return [];
      const end = addDays(start, 6);
      const off = db.lifeEvents.filter((e) => e.userId === id && (e.kind === 'injury' || e.kind === 'illness') && e.startDate <= end && e.endDate >= start);
      const isOff = (date: ISODate) => off.some((e) => e.startDate <= date && date <= e.endDate);
      const sessions = db.workouts.filter((w) => w.userId === id && w.date >= start && w.date <= end && w.sport !== 'rest' && !isUnplanned(w) && (id === me || w.status === 'completed' || !isOff(w.date)));
      const scores = sessions.flatMap((w) => demoScore(db, w) ?? []);
      return [{
        profile: toPublicProfile(profile),
        weekStart: start,
        planned: sessions.length,
        completed: sessions.filter((w) => w.status === 'completed').length,
        excused: sessions.filter((w) => w.status !== 'completed' && isOff(w.date)).length,
        excusedDays: id === me ? Array.from({ length: 7 }, (_, i) => addDays(start, i)).filter(isOff).length : 0,
        avgScore: scores.length > 0 ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10 : null,
      }];
    }),
  );
}
