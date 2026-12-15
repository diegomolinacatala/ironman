/**
 * Pure mapping of device calendar events (EventKit via expo-calendar) to busy
 * blocks. Privacy: only start, end, the event's own title and its id leave the
 * device — never attendees, notes or locations. The title stays in the user's
 * own account: friends only see "ocupado" and the AI coach only start/end.
 */
import type { BusyBlockDraft, DateRange } from '@/domain/types';

const DAY_MS = 86_400_000;
const MAX_BLOCK_MS = DAY_MS;
const MAX_TEXT = 200;

/** Subset of `ExpoCalendarEvent` we read. */
export interface CalendarEventLike {
  id: string;
  title?: string | null;
  startDate: string | Date;
  endDate: string | Date;
  allDay?: boolean | null;
  /** 'busy' | 'free' | 'tentative' | 'unavailable' | 'notSupported' */
  availability?: string | null;
  /** 'none' | 'confirmed' | 'tentative' | 'canceled' */
  status?: string | null;
}

export interface TimeWindow {
  start: Date;
  end: Date;
}

function toTime(value: string | Date): number {
  const time = value instanceof Date ? value.getTime() : new Date(value).getTime();
  return Number.isFinite(time) ? time : Number.NaN;
}

function cleanTitle(title: string | null | undefined): string | null {
  const trimmed = (title ?? '').trim();
  return trimmed ? trimmed.slice(0, MAX_TEXT) : null;
}

/** [from 00:00, day after `to` 00:00) in local time. */
export function rangeToWindow(range: DateRange): TimeWindow {
  const [fy, fm, fd] = range.from.split('-').map(Number);
  const [ty, tm, td] = range.to.split('-').map(Number);
  return {
    start: new Date(fy ?? 1970, (fm ?? 1) - 1, fd ?? 1, 0, 0, 0, 0),
    end: new Date(ty ?? 1970, (tm ?? 1) - 1, (td ?? 1) + 1, 0, 0, 0, 0),
  };
}

/** All-day events the user marked busy (vacations, trips): they block the whole day. */
const ALL_DAY_BUSY: readonly string[] = ['busy', 'unavailable'];

/**
 * True when the event blocks time: not free/transparent, not cancelled; an
 * all-day event only when it is explicitly busy or unavailable (iOS creates
 * all-day events as "free": birthdays, holidays and reminders never block).
 */
export function isBlockingEvent(event: CalendarEventLike): boolean {
  if (event.status === 'canceled') return false;
  if (event.allDay) return ALL_DAY_BUSY.includes(event.availability ?? '');
  if (event.availability === 'free') return false;
  return true;
}

/** Local midnight after `time`. */
function nextMidnight(time: number): number {
  const d = new Date(time);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 0, 0, 0, 0).getTime();
}

/** Local midnight on or before `time`. */
function midnightOf(time: number): number {
  const d = new Date(time);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0).getTime();
}

/**
 * [start, end) cut at every local midnight and at 24 h (the DB limit), so a
 * 25 h fall-back day becomes two chunks and no minute is lost.
 */
function splitByLocalDay(start: number, end: number): [number, number][] {
  const chunks: [number, number][] = [];
  for (let from = start; from < end; ) {
    const to = Math.min(nextMidnight(from), from + MAX_BLOCK_MS, end);
    chunks.push([from, to]);
    from = to;
  }
  return chunks;
}

function draftsFor(event: CalendarEventLike, chunks: [number, number][]): BusyBlockDraft[] {
  return chunks.map(([from, to]) => ({
    start: new Date(from).toISOString(),
    end: new Date(to).toISOString(),
    source: 'device_calendar',
    title: cleanTitle(event.title),
    externalId: event.id ? event.id.slice(0, MAX_TEXT) : null,
  }));
}

/** A busy all-day event (one or several days) as whole-day blocks per local day inside the window. */
function allDayBlocks(event: CalendarEventLike, window: TimeWindow): BusyBlockDraft[] {
  const rawStart = toTime(event.startDate);
  const rawEnd = toTime(event.endDate);
  if (!Number.isFinite(rawStart) || !Number.isFinite(rawEnd) || rawEnd < rawStart) return [];
  // EventKit ends all-day events at 23:59:59 of the last day (or at the next midnight).
  const last = Math.min(Math.max(rawEnd, rawStart + 1), window.end.getTime());
  const first = Math.max(midnightOf(rawStart), window.start.getTime());
  const end = last > first ? nextMidnightOnOrAfter(last) : first;
  return draftsFor(event, splitByLocalDay(first, Math.min(end, window.end.getTime())));
}

/** `time` itself when it is a local midnight, else the next one. */
function nextMidnightOnOrAfter(time: number): number {
  return midnightOf(time) === time ? time : nextMidnight(time);
}

/** A timed event as one block per local day (each at most 24 h), clipped to the window. */
function timedBlocks(event: CalendarEventLike, window: TimeWindow): BusyBlockDraft[] {
  const rawStart = toTime(event.startDate);
  const rawEnd = toTime(event.endDate);
  if (!Number.isFinite(rawStart) || !Number.isFinite(rawEnd) || rawEnd <= rawStart) return [];
  const start = Math.max(rawStart, window.start.getTime());
  const end = Math.min(rawEnd, window.end.getTime());
  return end > start ? draftsFor(event, splitByLocalDay(start, end)) : [];
}

/**
 * Busy blocks for the window: skips free / cancelled events (and all-day ones
 * not marked busy), turns busy all-day events into whole-day blocks (the
 * planner leaves those days empty), clips to the window, splits timed events per local day
 * and every block at 24 h (DB constraint) and drops duplicates (same event id and start, e.g. an
 * event present in two selected calendars).
 */
export function mapEventsToBusyBlocks(events: readonly CalendarEventLike[], window: TimeWindow): BusyBlockDraft[] {
  const seen = new Set<string>();
  return events
    .filter(isBlockingEvent)
    .flatMap((e) => (e.allDay ? allDayBlocks(e, window) : timedBlocks(e, window)))
    .filter((b) => {
      const key = `${b.externalId ?? ''}|${b.start}|${b.end}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => a.start.localeCompare(b.start));
}
