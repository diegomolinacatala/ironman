/**
 * «Máximo por día» (`availability.dayMaxMin`, pure): the most minutes the athlete can train on each
 * weekday, in automatic and manual mode, and a suggestion from the calendar's busy hours.
 */
import { addDays, startOfWeek, weekdayOf } from './dates';
import { busyRangesOn, mergeRanges, rangesLength } from './timeRanges';
import type { Availability, BusyBlock, ISODate } from './types';

export const DAY_CAP_MIN = 30;
export const DAY_CAP_MAX = 360;
export const DAY_CAP_STEP = 15;

/** Share of a day's free hours that training can sensibly take. [H] */
const FREE_SHARE = 0.25;
const DAY_START = 7 * 60;
const DAY_END = 22 * 60;
const SUGGEST_WEEKS = 4;

/** The day's maximum in minutes; null = no limit. */
export function dayCapOn(availability: Pick<Availability, 'dayMaxMin'>, date: ISODate): number | null {
  return availability.dayMaxMin?.[weekdayOf(date)] ?? null;
}

/** Seven values Monday to Sunday (minutes or null), or undefined when none is set or the value is odd. */
export function parseDayMax(raw: unknown): (number | null)[] | undefined {
  if (!Array.isArray(raw) || raw.length !== 7) return undefined;
  const days = raw.map((v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.min(DAY_CAP_MAX, Math.max(DAY_CAP_MIN, Math.round(v))) : null));
  return days.some((d) => d !== null) ? days : undefined;
}

/**
 * A maximum per weekday from the busy hours of the next four weeks: a quarter of what the usual
 * day leaves free between 07:00 and 22:00 (free day 3h 45', 8 h of classes 1h 45'). Null = nothing in the calendar.
 */
export function suggestDayMax(busy: readonly BusyBlock[], today: ISODate): (number | null)[] | null {
  const monday = startOfWeek(today);
  const taken = (date: ISODate) =>
    rangesLength(mergeRanges(busyRangesOn(date, busy).map((r) => ({ start: Math.max(DAY_START, r.start), end: Math.min(DAY_END, r.end) })).filter((r) => r.end > r.start)));
  const usual = Array.from({ length: 7 }, (_, weekday) => {
    const weeks = Array.from({ length: SUGGEST_WEEKS }, (_w, i) => addDays(monday, i * 7 + weekday)).filter((d) => d >= today);
    // The upper middle: a week of holidays does not make a day of classes look free.
    return weeks.map(taken).sort((a, b) => a - b)[Math.floor(weeks.length / 2)] ?? 0;
  });
  if (usual.every((m) => m === 0)) return null;
  return usual.map((m) => Math.max(DAY_CAP_MIN, Math.round(((DAY_END - DAY_START - m) * FREE_SHARE) / DAY_CAP_STEP) * DAY_CAP_STEP));
}
