import { formatDayLong, formatDuration } from '@/domain/dates';
import type { WeekSummary } from '@/domain/load';
import type { ISODate, Sport, Workout } from '@/domain/types';
import { displayDurationMin } from '@/features/workouts/format';

export interface BarSegment {
  sport: Sport;
  plannedMin: number;
  doneMin: number;
}

const SPORT_ORDER: readonly Sport[] = ['swim', 'bike', 'run', 'brick', 'strength', 'mobility', 'other'];

/** One segment per sport with planned time (or only done time: watch-imported), in the app's sport order. */
export function weekBarSegments(summary: WeekSummary): BarSegment[] {
  return SPORT_ORDER.flatMap((sport) => {
    const totals = summary.bySport[sport];
    if (!totals) return [];
    // Sessions nobody planned count 0 planned minutes: the bar still shows what was done.
    const plannedMin = totals.plannedMin > 0 ? totals.plannedMin : totals.completedMin;
    if (plannedMin <= 0) return [];
    return [{ sport, plannedMin, doneMin: Math.min(totals.completedMin, plannedMin) }];
  });
}

/** «14-20 dic»: the week range with a hyphen. */
export function weekRangeLabel(range: string): string {
  return range.replace(/\s–\s/, '-');
}

export interface WeekHours {
  /** The large figure: «2,2», or the whole line when there is nothing to compare. */
  value: string;
  /** «de 9,8 h»; null when nothing was planned. */
  rest: string | null;
}

/** Hours done of planned: «2,2» «de 9,8 h». Without a plan, what was done, or «Sin horas». */
export function weekHours(summary: WeekSummary, hours: (min: number) => string): WeekHours {
  if (summary.plannedMin > 0) return { value: hours(summary.completedMin), rest: `de ${hours(summary.plannedMin)} h` };
  return { value: summary.completedMin > 0 ? `${hours(summary.completedMin)} h` : 'Sin horas', rest: null };
}

export interface DayBar {
  date: ISODate;
  /** Minutes per sport, in the app's sport order. */
  segments: { sport: Sport; minutes: number }[];
}

/** Minutes of each day split by sport (what was done, or what is planned). Rest and skipped sessions add nothing. */
export function dayBars(workouts: readonly Workout[], days: readonly ISODate[]): DayBar[] {
  return days.map((date) => {
    const counted = workouts.filter((w) => w.date === date && w.sport !== 'rest' && w.status !== 'skipped');
    const segments = SPORT_ORDER.map((sport) => ({
      sport,
      minutes: counted.filter((w) => w.sport === sport).reduce((sum, w) => sum + displayDurationMin(w), 0),
    })).filter((s) => s.minutes > 0);
    return { date, segments };
  });
}

/** A short session is still a visible block. */
const MIN_BLOCK = 8;

/** Height of every block, the longest day filling the plot. */
export function barHeights(bars: readonly DayBar[], plot: number): number[][] {
  const longest = Math.max(1, ...bars.map((day) => day.segments.reduce((sum, s) => sum + s.minutes, 0)));
  return bars.map((day) => day.segments.map((s) => Math.max(MIN_BLOCK, Math.round((s.minutes / longest) * plot))));
}

/** «lunes 21, descanso. martes 22, 1 h 30 min»: the chart for VoiceOver. */
export function dayBarsLabel(bars: readonly DayBar[]): string {
  return bars
    .map((day) => {
      const minutes = day.segments.reduce((sum, s) => sum + s.minutes, 0);
      return `${formatDayLong(day.date)}, ${minutes > 0 ? formatDuration(minutes) : 'descanso'}`;
    })
    .join('. ');
}
