/** «Racha con un amigo» in the demo: mirrors `20261228000100_shared_streaks.sql` (same rules). The notice of a pause goes to the friend, who is simulated: left out. */
import { addDays, startOfWeek } from '@/domain/dates';
import { isUnplanned } from '@/domain/load';
import { weekTarget } from '@/domain/score';
import type { ISODate, SharedStreak, StreakWeek, UUID } from '@/domain/types';

import { RepositoryError } from '../repository';
import { profileOf, type DemoClock, type DemoDb, type DemoStreak } from './db';
import { notify } from './events';
import { areFriends } from './jointOps';

const EMPTY_WEEKS = 3;

const has = (s: DemoStreak, user: UUID) => s.requesterId === user || s.addresseeId === user;
const otherOf = (s: DemoStreak, user: UUID) => (s.requesterId === user ? s.addresseeId : s.requesterId);
const nameOf = (db: DemoDb, user: UUID) => profileOf(db, user)?.displayName ?? 'Alguien';

function weekState(db: DemoDb, user: UUID, week: ISODate): StreakWeek | 'empty' {
  const end = addDays(week, 6);
  const plan = db.workouts.filter((w) => w.userId === user && w.date >= week && w.date <= end && w.sport !== 'rest' && !isUnplanned(w));
  if (plan.length > 0 && plan.filter((w) => w.status === 'completed').length >= weekTarget(plan.length)) return 'done';
  if (db.lifeEvents.some((e) => e.userId === user && (e.kind === 'injury' || e.kind === 'illness') && e.startDate <= end && e.endDate >= week)) return 'paused';
  return plan.length === 0 ? 'empty' : 'open';
}

function weeksOf(db: DemoDb, s: DemoStreak, start: ISODate, now: ISODate): number {
  let weeks = 0;
  let empty = 0;
  for (let week = start; week <= now; week = addDays(week, 7)) {
    const a = weekState(db, s.requesterId, week);
    const b = weekState(db, s.addresseeId, week);
    if (a === 'done' && b === 'done') {
      weeks += 1;
      empty = 0;
    } else if (week === now || a === 'paused' || b === 'paused') continue;
    else if (a !== 'open' && b !== 'open') {
      empty += 1;
      if (empty >= EMPTY_WEEKS) weeks = 0;
    } else {
      weeks = 0;
      empty = 0;
    }
  }
  return weeks;
}

export function listStreaksFor(db: DemoDb, me: UUID, today: ISODate): SharedStreak[] {
  const now = startOfWeek(today);
  const current = (user: UUID): StreakWeek => {
    const state = weekState(db, user, now);
    return state === 'empty' ? 'open' : state;
  };
  return (db.streaks ?? [])
    .filter((s) => has(s, me) && areFriends(db, me, otherOf(s, me)))
    .map((s) => {
      const friendId = otherOf(s, me);
      return {
        id: s.id,
        friendId,
        friendName: nameOf(db, friendId),
        status: s.startedOn ? 'active' : s.requesterId === me ? 'asked' : 'invited',
        weeks: s.startedOn ? weeksOf(db, s, s.startedOn, now) : 0,
        mine: s.startedOn ? current(me) : 'open',
        theirs: s.startedOn ? current(friendId) : 'open',
      };
    });
}

export function proposeStreak(db: DemoDb, me: UUID, friendId: UUID, clock: DemoClock): DemoDb {
  if (!areFriends(db, me, friendId)) throw new RepositoryError('forbidden', 'Solo puedes tener una racha con tus amigos.');
  const existing = (db.streaks ?? []).find((s) => has(s, me) && has(s, friendId));
  if (existing) return !existing.startedOn && existing.addresseeId === me ? respondStreak(db, me, existing.id, true, clock) : db;
  const next = { ...db, streaks: [...(db.streaks ?? []), { id: clock.newId(), requesterId: me, addresseeId: friendId, startedOn: null }] };
  return notify(next, friendId, {
    type: 'streak_invite',
    title: `${nameOf(db, me)} quiere una racha contigo`,
    body: 'Una semana más cada vez que los dos cumplís vuestro plan.',
    data: { url: `/friends/${me}`, friendId: me },
  }, clock);
}

export function respondStreak(db: DemoDb, me: UUID, id: UUID, accept: boolean, clock: DemoClock): DemoDb {
  const streak = (db.streaks ?? []).find((s) => s.id === id && s.addresseeId === me && !s.startedOn);
  if (!streak) throw new RepositoryError('not_found', 'Esta invitación ya no existe.');
  if (!accept) return endStreak(db, me, id);
  const startedOn = startOfWeek(clock.today);
  return notify({ ...db, streaks: (db.streaks ?? []).map((s) => (s.id === id ? { ...s, startedOn } : s)) }, streak.requesterId, {
    type: 'streak_accepted',
    title: `Ya tienes una racha con ${nameOf(db, me)}`,
    body: 'Esta semana ya cuenta si los dos cumplís.',
    data: { url: `/friends/${me}`, friendId: me },
  }, clock);
}

export function endStreak(db: DemoDb, me: UUID, id: UUID): DemoDb {
  return { ...db, streaks: (db.streaks ?? []).filter((s) => !(s.id === id && has(s, me))) };
}
