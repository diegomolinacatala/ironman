/**
 * When the rules coach moves a session to another day, the hour it keeps must not land on top of
 * something else of that day (another timed session, a calendar block, a timed imprevisto). The free
 * gaps come from the re-planner's own helpers (the athlete's training windows included). Pure.
 */
import { timeToMinutes } from '@/domain/dates';
import { eventRangeOn } from '@/domain/freeTime';
import { makeCtx, pickStartTime, startPlan } from '@/domain/replanCore';
import { busyRangesOn, type MinuteRange } from '@/domain/timeRanges';
import type { ISODate, ISOTime, Workout } from '@/domain/types';

import { quoted, type EditContext } from './coachWords';

export interface MoveSlot {
  /** Start time to send with the move; undefined keeps the session's own (nothing in the way). */
  toStartTime?: ISOTime | null;
  /** What the kept or asked-for hour overlaps (names for the sentence). */
  clashes: string[];
  /** The hour was changed to a free gap. */
  relocated: boolean;
  /** Nothing free that day: moved without an hour. */
  noGap: boolean;
}

const overlaps = (a: MinuteRange, b: MinuteRange): boolean => a.start < b.end && b.start < a.end;

/** Names of what `range` overlaps on `date` (other timed sessions, calendar blocks, timed imprevistos). */
function clashesOn(ctx: EditContext, date: ISODate, range: MinuteRange, movingId: string): string[] {
  const sessions = ctx.workouts
    .filter((w) => w.id !== movingId && w.date === date && w.status === 'planned' && w.sport !== 'rest' && w.startTime)
    .filter((w) => {
      const start = timeToMinutes(w.startTime ?? '');
      return Number.isFinite(start) && overlaps(range, { start, end: start + w.durationMin });
    })
    .map(quoted);
  const blocks = busyRangesOn(date, ctx.replanInput.busyBlocks ?? []).some((r) => overlaps(range, r)) ? ['tu calendario'] : [];
  const events = (ctx.replanInput.lifeEvents ?? [])
    .filter((e) => {
      const r = eventRangeOn(e, date);
      return r !== null && overlaps(range, r);
    })
    .map((e) => `«${e.title}»`);
  return [...sessions, ...blocks, ...events];
}

/**
 * The hour for `target` on `toDate`. An hour the athlete asked for is kept (with what it overlaps, to
 * say it); the session's own hour is kept when free, else a free start of that day, else no hour.
 */
export function slotForMove(ctx: EditContext, target: Workout, toDate: ISODate, asked: ISOTime | null): MoveSlot {
  const hour = asked ?? target.startTime;
  if (!hour) return { clashes: [], relocated: false, noGap: false };
  const start = timeToMinutes(hour);
  const clashes = Number.isFinite(start) ? clashesOn(ctx, toDate, { start, end: start + target.durationMin }, target.id) : [];
  if (asked) return { toStartTime: asked, clashes, relocated: false, noGap: false };
  if (clashes.length === 0) return { clashes, relocated: false, noGap: false };
  const input = { ...ctx.replanInput, today: ctx.today, weekWorkouts: [...ctx.workouts] };
  const pick = pickStartTime(startPlan(input), makeCtx(input), target, toDate, target.durationMin, { needTime: true });
  return pick.ok && pick.time ? { toStartTime: pick.time, clashes, relocated: true, noGap: false } : { toStartTime: null, clashes, relocated: false, noGap: true };
}
