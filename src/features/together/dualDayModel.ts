/**
 * "Tú y Álex" side by side (pure, unit-tested): one day as two hour columns that share the same
 * time axis, so both agendas and the common free time read at a glance. Also turns a tapped
 * activity into the quedada that proposes it.
 */
import { timeToMinutes } from '@/domain/dates';
import type { ISODate, ISOTime, JointSessionDraft, UUID } from '@/domain/types';

import { clampDuration, defaultTitle, JOINT_LIMITS } from './jointForm';
import type { CompareDay, LaneEntry, Slot } from './types';

/** Points per hour of the side-by-side grid. */
export const HOUR_HEIGHT = 44;
/** Shortest block drawn (fits the icon and one line). */
export const MIN_BLOCK_HEIGHT = 30;
const DEFAULT_START_HOUR = 7;
const DEFAULT_END_HOUR = 21;

export interface HourRange {
  startHour: number;
  endHour: number;
}

function endMinutes(entry: LaneEntry): number | null {
  if (!entry.startTime) return null;
  if (entry.endTime) return timeToMinutes(entry.endTime);
  return timeToMinutes(entry.startTime) + (entry.durationMin ?? 60);
}

/** 07–21 by default, widened to whatever either of you (or a common slot) has that day. */
export function dayHourRange(day: Pick<CompareDay, 'mine' | 'theirs' | 'slots'>): HourRange {
  const starts: number[] = [];
  const ends: number[] = [];
  for (const entry of [...day.mine, ...day.theirs]) {
    if (!entry.startTime) continue;
    starts.push(timeToMinutes(entry.startTime));
    ends.push(endMinutes(entry) ?? timeToMinutes(entry.startTime));
  }
  for (const slot of day.slots) {
    starts.push(timeToMinutes(slot.start));
    ends.push(timeToMinutes(slot.end));
  }
  const startHour = Math.max(0, Math.min(DEFAULT_START_HOUR, ...starts.map((m) => Math.floor(m / 60))));
  const endHour = Math.min(24, Math.max(DEFAULT_END_HOUR, ...ends.map((m) => Math.ceil(m / 60))));
  return { startHour, endHour };
}

export interface PlacedBlock {
  entry: LaneEntry;
  top: number;
  height: number;
  /** Overlaps share the column: lane index and lane count. */
  lane: number;
  lanes: number;
}

/** Timed entries of one column with their position; overlapping ones get side-by-side lanes. */
export function placeBlocks(entries: readonly LaneEntry[], range: HourRange, hourHeight = HOUR_HEIGHT): PlacedBlock[] {
  const timed = entries
    .filter((e) => e.startTime)
    .map((entry) => {
      const start = timeToMinutes(entry.startTime ?? '00:00');
      const end = Math.max(start + 15, endMinutes(entry) ?? start + 60);
      return { entry, start, end };
    })
    .sort((a, b) => a.start - b.start || b.end - a.end);

  // Greedy lanes inside each cluster of overlapping entries.
  const placed: PlacedBlock[] = [];
  let cluster: { item: (typeof timed)[number]; lane: number }[] = [];
  let clusterEnd = -1;
  const flush = () => {
    const lanes = Math.max(1, ...cluster.map((c) => c.lane + 1));
    for (const { item, lane } of cluster) {
      const top = ((item.start - range.startHour * 60) / 60) * hourHeight;
      const height = Math.max(MIN_BLOCK_HEIGHT, ((item.end - item.start) / 60) * hourHeight);
      placed.push({ entry: item.entry, top, height, lane, lanes });
    }
    cluster = [];
  };
  for (const item of timed) {
    if (item.start >= clusterEnd && cluster.length > 0) flush();
    const laneEnds = new Map<number, number>();
    for (const c of cluster) laneEnds.set(c.lane, Math.max(laneEnds.get(c.lane) ?? 0, c.item.end));
    let lane = 0;
    while ((laneEnds.get(lane) ?? -1) > item.start) lane += 1;
    cluster.push({ item, lane });
    clusterEnd = Math.max(clusterEnd, item.end);
  }
  if (cluster.length > 0) flush();
  return placed;
}

/** Entries without a time (shown in a row above the grid). */
export function untimed(entries: readonly LaneEntry[]): LaneEntry[] {
  return entries.filter((e) => !e.startTime);
}

/** A common slot as a band across both columns. */
export function slotBand(slot: Slot, range: HourRange, hourHeight = HOUR_HEIGHT): { top: number; height: number } {
  const start = timeToMinutes(slot.start);
  const end = timeToMinutes(slot.end);
  return { top: ((start - range.startHour * 60) / 60) * hourHeight, height: ((end - start) / 60) * hourHeight };
}

/** Day opened first: today when it is in the week, else the first day with a common slot, else Monday. */
export function defaultDay(days: readonly Pick<CompareDay, 'date' | 'isToday' | 'isPast' | 'slots'>[]): ISODate | null {
  const todayDay = days.find((d) => d.isToday);
  if (todayDay) return todayDay.date;
  const withSlot = days.find((d) => !d.isPast && d.slots.length > 0);
  return withSlot?.date ?? days[0]?.date ?? null;
}

/** A friend's activity can be proposed when it is a visible, future workout not already shared. */
export function canProposeFriendEntry(entry: LaneEntry, date: ISODate, today: ISODate, nowTime: ISOTime | null = null): boolean {
  // Today's session whose hour has already passed cannot be done together any more.
  const started = date === today && nowTime !== null && entry.startTime !== null && entry.startTime < nowTime;
  return !started && entry.kind === 'workout' && entry.sport !== null && entry.sport !== 'rest' && !entry.isJoint && entry.status !== 'completed' && date >= today;;
}

/** My own workout can become a quedada with the friend (same rules, plus it must be mine). */
export function canInviteToMine(entry: LaneEntry, date: ISODate, today: ISODate, nowTime: ISOTime | null = null): boolean {
  return entry.workout !== null && canProposeFriendEntry(entry, date, today, nowTime);
}

/**
 * The quedada that proposes doing a friend's session with them: same sport, day, time, length,
 * intensity and title. The friend gets the invite (and its push) as soon as it is sent.
 */
export function draftFromFriendEntry(entry: LaneEntry, date: ISODate, friendId: UUID): JointSessionDraft | null {
  if (entry.kind !== 'workout' || !entry.sport || entry.sport === 'rest') return null;
  const title = (entry.title?.trim() || defaultTitle(entry.sport)).slice(0, JOINT_LIMITS.titleMax);
  return {
    sport: entry.sport,
    date,
    startTime: entry.startTime,
    durationMin: clampDuration(entry.durationMin ?? JOINT_LIMITS.defaultDuration),
    intensity: entry.intensity ?? 'endurance',
    title,
    location: null,
    notes: null,
    inviteeIds: [friendId],
    fromWorkoutId: null,
    isOpen: false,
  };
}

/** The quedada that invites the friend to one of my sessions (linked, so no duplicate is created). */
export function draftFromMyEntry(entry: LaneEntry, date: ISODate, friendId: UUID): JointSessionDraft | null {
  const draft = draftFromFriendEntry(entry, date, friendId);
  if (!draft || !entry.workout) return null;
  return { ...draft, fromWorkoutId: entry.workout.id };
}

/** What I already have at that time (to warn before proposing): titles of overlapping entries. */
export function myClashes(mine: readonly LaneEntry[], entry: LaneEntry): string[] {
  if (!entry.startTime) return [];
  const start = timeToMinutes(entry.startTime);
  const end = endMinutes(entry) ?? start + 60;
  return mine
    .filter((m) => m.startTime && m.key !== entry.key)
    .filter((m) => {
      const mStart = timeToMinutes(m.startTime ?? '00:00');
      const mEnd = endMinutes(m) ?? mStart + 60;
      return mStart < end && start < mEnd;
    })
    .map((m) => m.title ?? (m.kind === 'busy' ? 'Ocupado' : 'Otro plan'));
}

/** Short day summary for the day strip's VoiceOver label. */
export function dayStripLabel(day: Pick<CompareDay, 'mine' | 'theirs' | 'slots'>, friendName: string): string {
  const count = (list: readonly LaneEntry[]) => list.filter((e) => e.kind === 'workout').length;
  const sessions = (n: number) => (n === 1 ? '1 entreno' : `${n} entrenos`);
  const parts = [`tú ${sessions(count(day.mine))}`, `${friendName} ${sessions(count(day.theirs))}`];
  if (day.slots.length > 0) parts.push('tenéis huecos comunes');
  return parts.join(', ');
}
