/**
 * COROS calendar through the official MCP (docs/ARCHITECTURE.md §39): one workout on one date,
 * replaced in place by its `idInPlan`. It has no delete and no move, so what is no longer planned
 * becomes an entry without content. Its answers are prose: what is not understood is never taken
 * for an empty calendar or for a saved workout.
 */
import { CorosApiError } from '../coros/mcp.ts';
import type { CorosMcp } from '../coros/mcp.ts';
import { deviceSummary, watchName, watchTarget } from '../planning/device.ts';
import type { StepContext, WatchMetric } from '../planning/device.ts';
import { groupSteps } from '../planning/device-plan.ts';
import type { StepBlock } from '../planning/device-plan.ts';
import type { ISODate, WorkoutStep } from '../types.ts';
import { WatchError } from './calendar.ts';
import type { RemoteEntry, RemoteRef, WatchCalendar, WatchSport } from './calendar.ts';

const SPORT_TYPE: Readonly<Record<WatchSport, number>> = { run: 1, bike: 2 };
const SECTION_TYPE: Readonly<Record<WorkoutStep['kind'], number>> = { warmup: 1, work: 2, recovery: 3, rest: 3, cooldown: 4 };
/** intensityType and the bounds COROS accepts (bpm, s/km, W). */
const INTENSITY: Readonly<Record<WatchMetric, { type: number; min: number; max: number }>> = {
  hr: { type: 1, min: 30, max: 240 },
  pace: { type: 2, min: 120, max: 1499 },
  power: { type: 4, min: 10, max: 2000 },
};
const MAX_REPEATS = 20;
const NAME_MAX = 100;
export const EMPTY_NAME = 'Sin entreno';

const compact = (date: ISODate): string => date.replaceAll('-', '');

function amount(step: WorkoutStep): Record<string, number> {
  if (step.durationMin) return { targetType: 2, targetValue: Math.max(1, Math.round(step.durationMin * 60)) };
  if (step.distanceM) return { targetType: 1, targetValue: Math.max(1, Math.round(step.distanceM)) };
  // Until the athlete presses lap.
  return { targetType: 4 };
}

function intensity(step: WorkoutStep, ctx: StepContext): Record<string, number> {
  const target = watchTarget(step, ctx);
  if (!target) return {};
  const { type, min, max } = INTENSITY[target.metric];
  const bound = (v: number): number => Math.min(max, Math.max(min, Math.round(v)));
  return { intensityType: type, intensityValueStart: bound(target.range.min), intensityValueEnd: bound(target.range.max) };
}

function section(step: WorkoutStep, ctx: StepContext, inGroup: boolean): Record<string, unknown> {
  const type = SECTION_TYPE[step.kind];
  // Inside a group COROS only takes training and recovery.
  return { sectionType: inGroup && type !== 3 ? 2 : type, ...amount(step), ...intensity(step, ctx) };
}

function sections(block: StepBlock, ctx: StepContext): Record<string, unknown>[] {
  if (block.type === 'step') return [section(block.step, ctx, false)];
  const sets = block.steps.map((s) => section(s, ctx, true));
  const groups = Math.ceil(block.times / MAX_REPEATS);
  return Array.from({ length: groups }, (_, i) => ({ intervalGroup: true, repeats: Math.min(MAX_REPEATS, block.times - i * MAX_REPEATS), sets }));
}

export function corosCourse(ctx: StepContext): Record<string, unknown> {
  return {
    sportType: SPORT_TYPE[ctx.leg.sport as WatchSport],
    courseName: watchName(ctx).slice(0, NAME_MAX),
    courseDescription: deviceSummary(ctx.workout, ctx.thresholds, { raceDistance: ctx.raceDistance }),
    sections: groupSteps(ctx.leg.steps).flatMap((b) => sections(b, ctx)),
  };
}

function emptyCourse(sport: WatchSport): Record<string, unknown> {
  return {
    sportType: SPORT_TYPE[sport],
    courseName: EMPTY_NAME,
    courseDescription: 'Esta sesión ya no está en tu plan de RoadTo.',
    sections: [{ sectionType: 2, targetType: 4 }],
  };
}

/**
 * The report of queryTrainingSchedule: a date, then its workouts, each one a name followed by where it
 * comes from ("Standalone workout…" or "Plan ID: …") and its `idInPlan`.
 */
export function parseSchedule(text: string): RemoteEntry[] {
  const unreadable = new WatchError('unavailable', 'No hemos podido leer tu calendario de COROS.');
  if (/^\s*no training schedule found/i.test(text)) return [];
  if (!/^\s*training schedule\b/i.test(text)) throw unreadable;
  const entries: { date: ISODate | null; name: string; standalone: boolean; id: string | null; completed: boolean }[] = [];
  let date: ISODate | null = null;
  let previous = '';
  for (const line of text.split(/\r?\n/).map((l) => l.trim())) {
    const day = /^(\d{4}-\d{2}-\d{2})(?:\s|$)/.exec(line);
    if (day) date = day[1];
    if (/^(standalone workout\b|plan id:)/i.test(line)) {
      entries.push({ date, name: previous, standalone: /^standalone/i.test(line), id: null, completed: false });
    }
    const current = entries.at(-1);
    const id = /^idInPlan:\s*(\d+)/i.exec(line);
    if (id) {
      if (!current || current.id) throw unreadable;
      current.id = id[1];
    }
    if (current && /^status:\s*completed/i.test(line)) current.completed = true;
    previous = line;
  }
  return entries.flatMap(({ date: d, name, standalone, id, completed }) => {
    if (!id) return [];
    if (!d || !name) throw unreadable;
    return [{ remoteId: id, scheduleId: null, date: d, name, standalone, completed }];
  });
}

/** The id an answer gives to the workout just saved: the one it had, else one that was not there. */
function savedId(text: string, known: readonly string[], had: string | null): string | null {
  if (/\b(fail(ed|ure)?|error|cannot|can't|could not|unable|not (found|editable|allowed|supported)|already completed|rejected)\b/i.test(text.trim().split('\n', 1)[0])) return null;
  const ids = [...text.matchAll(/idInPlan\D{0,20}(\d+)/gi)].map((m) => m[1]);
  return ids.find((id) => id === had) ?? ids.find((id) => !known.includes(id)) ?? null;
}

/** `connect` gives a client with a valid token; it is only called when there is something to do. */
export function corosCalendar(connect: () => Promise<CorosMcp>): WatchCalendar {
  let client: Promise<CorosMcp> | null = null;
  const call = async (tool: string, args: Record<string, unknown>): Promise<string> => {
    try {
      client ??= connect();
      return await (await client).callTool(tool, args);
    } catch (error) {
      if (!(error instanceof CorosApiError)) throw error;
      if (error.status === 401 || error.status === 403) throw new WatchError('auth', `COROS ${tool}: ${error.status}`);
      // 502 = the tool answered with an error: about this workout when it was writing one.
      if (error.status === 502 && tool !== 'queryTrainingSchedule') throw new WatchError('rejected', `COROS ${tool}: ${error.status}`);
      throw new WatchError('unavailable', `COROS ${tool}: ${error.status}`);
    }
  };
  // COROS only promises an idInPlan to be unique on its date: ours carries the date too.
  const key = (date: ISODate, id: string): string => `${date}/${id}`;
  const idsOf = (date: ISODate, keys: readonly string[]): string[] => keys.flatMap((k) => (k.startsWith(`${date}/`) ? k.slice(11) : []));
  const list: WatchCalendar['list'] = async (from, to) =>
    parseSchedule(await call('queryTrainingSchedule', { startDate: compact(from), endDate: compact(to) })).map((e) => ({ ...e, remoteId: key(e.date, e.remoteId) }));

  const replace = async (ref: RemoteRef, date: ISODate, course: Record<string, unknown>, known: readonly string[]): Promise<RemoteRef> => {
    const [idInPlan] = idsOf(date, [ref.remoteId]);
    const text = await call('updateScheduledWorkout', { date: compact(date), idInPlan, course });
    const id = savedId(text, idsOf(date, known), idInPlan);
    if (!id) throw new WatchError('rejected', 'COROS no confirmó el cambio.');
    return { remoteId: key(date, id), scheduleId: null };
  };

  return {
    brand: 'COROS',
    canDelete: false,
    payload: corosCourse,
    list,
    async put(entry, ref, { known }) {
      if (ref) return replace(ref, entry.date, entry.payload, known);
      const text = await call('createScheduledWorkout', { date: compact(entry.date), course: entry.payload });
      // The answer also lists the other workouts of that day: only an id that was not there is ours.
      const id = savedId(text, idsOf(entry.date, known), null);
      if (id) return { remoteId: key(entry.date, id), scheduleId: null };
      const found = (await list(entry.date, entry.date)).find((e) => e.name === entry.name && e.standalone && !known.includes(e.remoteId));
      if (!found) throw new WatchError('rejected', 'COROS no confirmó el entreno.');
      return { remoteId: found.remoteId, scheduleId: null };
    },
    clear: (ref, date, sport) => replace(ref, date, emptyCourse(sport), []),
  };
}
