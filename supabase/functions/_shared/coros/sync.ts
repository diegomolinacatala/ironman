/**
 * COROS sync through the official COROS MCP (last 14 days; 28 after connecting):
 * wellness reports → daily_metrics (source 'coros', merged per field), activities →
 * complete matching planned workouts or insert completed unplanned ones with external_id
 * 'coros:<labelId>' (the same key the Claude connector's log_completed_activity uses, so an
 * activity Claude already logged is never imported twice). With the athlete's agreement
 * (`profiles.coros_files`), the newest sessions also get what their FIT file says
 * (garmin/analysis.ts: heart rate, pace, power… along the session, route, laps).
 */
import { addDays, todayIn } from '../dates.ts';
import type { Logger } from '../log.ts';
import { errorInfo } from '../log.ts';
import { analysisCandidates, analyzeActivities, BACKLOG_DAYS } from '../garmin/analysis.ts';
import { sportLabel } from '../planning/labels.ts';
import { findCompletedLookalike, matchActivity } from '../planning/match.ts';
import type { CompletedWorkoutInsert, MetricsUpsert, PlanningStore } from '../planning/store.ts';
import type { CompletedData, Intensity, SyncResult, UUID, Workout } from '../types.ts';
import { timeToMinutes } from '../dates.ts';
import { CorosApiError } from './mcp.ts';
import type { CorosMcp } from './mcp.ts';
import {
  mergeDays,
  parseActivityDetail,
  parseDailyHealth,
  parseRecovery,
  parseSleepHrv,
  parseSleepOverview,
  parseSportRecords,
  parseTrainingLoad,
  parseVo2max,
  yyyymmdd,
} from './parse.ts';
import type { CorosActivity, CorosActivityDetail, DayPart } from './parse.ts';

export const SYNC_DAYS = 14;
export const FIRST_SYNC_DAYS = 28;
const MAX_SYNC_DAYS = 28;
/** queryActivitySummary calls per sync (training load + focus of the new activities, then of those imported without load). */
export const MAX_DETAIL_CALLS = 30;
/** Apple Salud gets the elapsed time from COROS: same day, sport and start (± this) is the same session. */
const HEALTH_TWIN_START_TOLERANCE_MIN = 15;

export type CorosSyncStore = Pick<
  PlanningStore,
  'getProfile' | 'listWorkouts' | 'completeWorkout' | 'insertCompletedWorkout' | 'saveActivityAnalysis' | 'upsertMetrics'
>;

export interface CorosSyncDeps {
  /** The last two fill in the activities imported without their load. */
  store: CorosSyncStore & Pick<PlanningStore, 'saveActivityAnalysis' | 'setImportedIntensity'>;
  now: () => Date;
  logger: Logger;
}

export const externalIdOf = (labelId: string): string => `coros:${labelId}`;

/** COROS "Training Focus" → app intensity (COROS load is not on the TSS scale, so it is not used for this). */
export function intensityFromFocus(focus: string | null): Intensity {
  const f = (focus ?? '').toLowerCase();
  if (f.includes('recovery')) return 'recovery';
  if (f.includes('threshold')) return 'threshold';
  if (f.includes('tempo')) return 'tempo';
  if (f.includes('vo2') || f.includes('anaerobic') || f.includes('sprint')) return 'vo2';
  return 'endurance';
}

function completedFor(a: CorosActivity, nowIso: string): CompletedData {
  return {
    source: 'coros',
    externalId: externalIdOf(a.id),
    durationMin: a.durationMin,
    ...(a.distanceM !== null ? { distanceM: a.distanceM } : {}),
    ...(a.avgHr !== null ? { avgHr: a.avgHr } : {}),
    ...(a.tss !== null ? { tss: a.tss } : {}),
    completedAt: nowIso,
  };
}

/** A completed Apple Salud import of the same session (its duration is the elapsed time, so only the start is compared). */
export function healthTwin(a: CorosActivity, workouts: readonly Workout[]): Workout | null {
  if (!a.startTime) return null;
  const start = timeToMinutes(a.startTime);
  return (
    workouts.find(
      (w) =>
        w.status === 'completed' &&
        w.completed?.source === 'healthkit' &&
        w.date === a.date &&
        w.sport === a.sport &&
        w.startTime !== null &&
        Math.abs(timeToMinutes(w.startTime) - start) <= HEALTH_TWIN_START_TOLERANCE_MIN,
    ) ?? null
  );
}

export interface ImportPlan {
  completions: { workoutId: UUID; completed: CompletedData }[];
  inserts: CompletedWorkoutInsert[];
  skipped: number;
}

/** Pure: what to do with each activity given the user's workouts in the window. */
export function planActivityImport(
  activities: readonly CorosActivity[],
  workouts: readonly Workout[],
  nowIso: string,
  focusById: ReadonlyMap<string, string | null> = new Map(),
): ImportPlan {
  const known = new Set<string>();
  for (const w of workouts) {
    if (w.externalId) known.add(w.externalId);
    if (w.completed?.externalId) known.add(w.completed.externalId);
  }
  const used = new Set<UUID>();
  const plan: ImportPlan = { completions: [], inserts: [], skipped: 0 };
  const ordered = [...activities].sort((a, b) => (a.date + (a.startTime ?? '')).localeCompare(b.date + (b.startTime ?? '')));
  for (const a of ordered) {
    const key = externalIdOf(a.id);
    if (known.has(key) || findCompletedLookalike(a, workouts) || healthTwin(a, workouts)) {
      plan.skipped += 1;
      continue;
    }
    known.add(key);
    const completed = completedFor(a, nowIso);
    const match = matchActivity(a, workouts, used);
    if (match) {
      used.add(match.id);
      plan.completions.push({ workoutId: match.id, completed });
      continue;
    }
    plan.inserts.push({
      date: a.date,
      startTime: a.startTime,
      sport: a.sport,
      title: a.name ?? sportLabel(a.sport),
      durationMin: a.durationMin,
      distanceM: a.distanceM,
      intensity: intensityFromFocus(focusById.get(a.id) ?? null),
      completed,
      source: 'coros',
      externalId: key,
    });
  }
  return plan;
}

export function toMetricRows(parts: readonly DayPart[], nowIso: string): MetricsUpsert[] {
  return parts.map((p) => ({ ...p, raw: { source: 'COROS', via: 'coros_mcp', syncedAt: nowIso } }));
}

/** Calls a tool; a failing wellness report is logged and skipped, an auth failure aborts the sync. */
async function tryTool(mcp: CorosMcp, logger: Logger, name: string, args: Record<string, unknown>): Promise<string | null> {
  try {
    return await mcp.callTool(name, args);
  } catch (error) {
    if (error instanceof CorosApiError && (error.status === 401 || error.status === 403)) throw error;
    logger.warn('coros tool failed', { tool: name, ...errorInfo(error) });
    return null;
  }
}

async function fetchWellness(mcp: CorosMcp, logger: Logger, from: string, to: string, days: number, tz: string): Promise<DayPart[]> {
  const range = { startDate: yyyymmdd(from), endDate: yyyymmdd(to) };
  const [daily, sleep, hrv, load, recovery, fitness] = await Promise.all([
    tryTool(mcp, logger, 'queryDailyHealthData', { days }),
    tryTool(mcp, logger, 'querySleepOverview', range),
    tryTool(mcp, logger, 'querySleepHrv', range),
    tryTool(mcp, logger, 'queryEvoLab', { section: 'trainingLoad', days }),
    // Without dates these two answer today's snapshot.
    tryTool(mcp, logger, 'queryEvoLab', { section: 'recovery' }),
    tryTool(mcp, logger, 'queryEvoLab', { section: 'overview' }),
  ]);
  const parts: DayPart[] = [
    ...(daily ? parseDailyHealth(daily) : []),
    ...(sleep ? parseSleepOverview(sleep, tz) : []),
    ...(hrv ? parseSleepHrv(hrv) : []),
    ...(load ? parseTrainingLoad(load) : []),
  ];
  const readiness = recovery ? parseRecovery(recovery) : null;
  const vo2max = fitness ? parseVo2max(fitness) : null;
  if (readiness !== null || vo2max !== null) {
    parts.push({ date: to, ...(readiness !== null ? { trainingReadiness: readiness } : {}), ...(vo2max !== null ? { vo2max } : {}) });
  }
  return parts;
}

async function fetchDetail(mcp: CorosMcp, logger: Logger, a: CorosActivity): Promise<CorosActivityDetail | null> {
  const text = await tryTool(mcp, logger, 'queryActivitySummary', { labelId: a.id, sportType: Number(a.sportType) });
  return text ? parseActivityDetail(text) : null;
}

/** Training load + focus of activities not in the plan yet (bounded number of calls). */
async function fetchDetails(mcp: CorosMcp, logger: Logger, pending: readonly CorosActivity[]): Promise<Map<string, string | null>> {
  const focus = new Map<string, string | null>();
  for (const a of pending) {
    const detail = await fetchDetail(mcp, logger, a);
    if (!detail) continue;
    if (detail.trainingLoad !== null) a.tss = detail.trainingLoad;
    focus.set(a.id, detail.trainingFocus);
  }
  return focus;
}

/**
 * Activities this sync imported earlier without their training load, because the report failed that
 * day (from 2026-12-17 COROS had renamed it). They are already known, so nothing else reads them again.
 */
async function repairMissingLoad(
  deps: CorosSyncDeps,
  mcp: CorosMcp,
  userId: UUID,
  activities: readonly CorosActivity[],
  workouts: readonly Workout[],
  maxCalls: number,
): Promise<void> {
  if (maxCalls <= 0) return;
  const byId = new Map(activities.map((a) => [externalIdOf(a.id), a]));
  const incomplete = workouts.filter(
    (w) => w.status === 'completed' && w.completed?.source === 'coros' && typeof w.completed.tss !== 'number' && byId.has(w.completed.externalId ?? ''),
  );
  for (const w of incomplete.slice(-maxCalls)) {
    const externalId = w.completed?.externalId ?? '';
    const detail = await fetchDetail(mcp, deps.logger, byId.get(externalId)!);
    if (!detail || detail.trainingLoad === null) continue;
    try {
      // The load goes last: it is what marks the activity as complete.
      const intensity = intensityFromFocus(detail.trainingFocus);
      if (w.externalId === externalId && w.intensity === 'endurance' && intensity !== 'endurance') {
        await deps.store.setImportedIntensity(userId, w.id, externalId, intensity);
      }
      await deps.store.saveActivityAnalysis(userId, w.id, externalId, { tss: detail.trainingLoad });
    } catch (error) {
      deps.logger.warn('coros load repair failed', { workoutId: w.id, ...errorInfo(error) });
    }
  }
}

/** Rows the database rejected (constraint, race): logged and skipped, but remembered so a total failure is not hidden. */
interface RowFailures {
  first: unknown;
  failed: number;
  ok: number;
}

async function tryRow(deps: CorosSyncDeps, failures: RowFailures, what: string, run: () => Promise<unknown>): Promise<boolean> {
  try {
    const done = Boolean(await run());
    failures.ok += 1;
    return done;
  } catch (error) {
    deps.logger.warn('coros import row failed', { what, ...errorInfo(error) });
    if (failures.failed === 0) failures.first = error;
    failures.failed += 1;
    return false;
  }
}

async function applyImport(deps: CorosSyncDeps, userId: UUID, plan: ImportPlan): Promise<{ completed: number; inserted: number }> {
  const failures: RowFailures = { first: null, failed: 0, ok: 0 };
  let completed = 0;
  let inserted = 0;
  for (const c of plan.completions) {
    if (await tryRow(deps, failures, 'complete', () => deps.store.completeWorkout(userId, c.workoutId, c.completed))) completed += 1;
  }
  for (const row of plan.inserts) {
    if (await tryRow(deps, failures, 'insert', () => deps.store.insertCompletedWorkout(userId, row))) inserted += 1;
  }
  if (failures.failed > 0 && failures.ok === 0) throw failures.first;
  return { completed, inserted };
}

/**
 * The files of the newest sessions, if the athlete agreed: COROS asks for it, and gives 50 files a
 * day per person (4 per sync is far below). The download needs the COROS sport code, which only the
 * activity list brings: the list is read again around the sessions older than this sync's window.
 */
async function analyzeNewest(
  deps: CorosSyncDeps,
  mcp: CorosMcp,
  { userId, timezone, maxFiles }: SyncUserInput,
  recent: readonly CorosActivity[],
  to: string,
  nowIso: string,
): Promise<void> {
  const profile = await deps.store.getProfile(userId);
  if (!profile?.corosFiles) return;
  const workouts = await deps.store.listWorkouts(userId, addDays(to, -BACKLOG_DAYS), to);
  const codes = new Map(recent.map((a) => [externalIdOf(a.id), a.sportType]));
  const older = analysisCandidates(workouts, 'coros', maxFiles)
    .filter((c) => !codes.has(c.activityId))
    .map((c) => c.date)
    .sort();
  // An empty list may also be a COROS that is not answering: only a list with others in it says the session is gone.
  let unanswered = false;
  if (older.length) {
    const range = { startDate: yyyymmdd(addDays(older[0], -1)), endDate: yyyymmdd(addDays(older[older.length - 1], 1)), limit: 100 };
    const listed = parseSportRecords(await mcp.callTool('querySportRecords', range), timezone);
    unanswered = listed.length === 0;
    for (const a of listed) codes.set(externalIdOf(a.id), a.sportType);
  }
  await analyzeActivities(deps, {
    userId,
    source: 'coros',
    workouts,
    thresholds: profile.thresholds,
    nowIso,
    limit: maxFiles,
    download: async ({ activityId }) => {
      const sportType = Number(codes.get(activityId));
      if (!sportType && unanswered) throw new CorosApiError(502, 'COROS no devolvió la lista de actividades.');
      return sportType ? mcp.callFile('downloadActivityFitFiles', { labelId: activityId.replace(/^coros:/, ''), sportType }) : null;
    },
    isFinal: (error) => error instanceof CorosApiError && [401, 403, 429].includes(error.status),
  });
}

export interface SyncUserInput {
  userId: UUID;
  timezone: string;
  /** Days back from today, inclusive (default SYNC_DAYS, max 28). */
  days?: number;
  maxFiles?: number;
}

/** Syncs one user. Throws CorosApiError(401/403) when COROS no longer accepts the token. */
export async function syncCorosUser(deps: CorosSyncDeps, mcp: CorosMcp, input: SyncUserInput): Promise<SyncResult> {
  const now = deps.now();
  const nowIso = now.toISOString();
  const days = Math.max(1, Math.min(MAX_SYNC_DAYS, Math.round(input.days ?? SYNC_DAYS)));
  const to = todayIn(input.timezone, now);
  const from = addDays(to, -(days - 1));

  // The activity list is the one call that must work: without it COROS is not answering.
  const recordsText = await mcp.callTool('querySportRecords', { startDate: yyyymmdd(from), endDate: yyyymmdd(to), limit: 100 });
  const activities = parseSportRecords(recordsText, input.timezone).filter((a) => a.date >= from && a.date <= to);
  const workouts = await deps.store.listWorkouts(input.userId, from, to);
  const known = new Set<string>(workouts.flatMap((w) => [w.externalId, w.completed?.externalId].filter((x): x is string => !!x)));
  const pending = activities.filter((a) => !known.has(externalIdOf(a.id))).slice(-MAX_DETAIL_CALLS);
  const focus = await fetchDetails(mcp, deps.logger, pending);
  const { completed, inserted } = await applyImport(deps, input.userId, planActivityImport(activities, workouts, nowIso, focus));
  await repairMissingLoad(deps, mcp, input.userId, activities, workouts, MAX_DETAIL_CALLS - pending.length);

  const parts = mergeDays(await fetchWellness(mcp, deps.logger, from, to, days, input.timezone), from, to);
  const metricsDays = parts.length ? await deps.store.upsertMetrics(input.userId, 'coros', toMetricRows(parts, nowIso)) : 0;
  await analyzeNewest(deps, mcp, input, activities, to, nowIso).catch((error) => {
    // What was imported stands without its files.
    deps.logger.warn('coros files failed', { userId: input.userId, ...errorInfo(error) });
  });
  return {
    metricsDays,
    activitiesImported: inserted,
    workoutsCompleted: completed,
    message: `COROS sincronizado: ${metricsDays} días de bienestar, ${completed} entrenos completados y ${inserted} actividades nuevas.`,
  };
}
