/**
 * After each sync with a watch (Garmin and COROS): downloads the activity file of the newest
 * sessions that have not been read yet and stores what the summary does not bring:
 * - in `completed`, the metrics of streamMetrics.ts (normalized power, IF, power curve, aerobic
 *   decoupling and heart-rate drift; bike and run from 20 min);
 * - in `workout_routes`, the GPS track (route.ts);
 * - in `workout_streams`, the session along its time: heart rate, pace, power, cadence, altitude,
 *   zones, splits, laps and best efforts (planning/domain/activityStreams.ts), for every sport.
 *
 * At most MAX_PER_SYNC files per sync (each is one more call and a few hundred KB), newest first:
 * the scheduled sync works through the backlog. `streamsAt` is written also when the file had
 * nothing to measure or does not exist, so each activity is downloaded once; a timeout or an error
 * of the watch's cloud leaves it for the next sync. Never throws: the sync result stands.
 */
import { errorInfo } from '../log.ts';
import type { Logger } from '../log.ts';
import { buildActivityStreams } from '../planning/domain/activityStreams.ts';
import type { ActivitySeries, PlanningStore } from '../planning/store.ts';
import type { CompletedData, ISODate, Sport, Thresholds, UUID, Workout } from '../types.ts';
import { GarminApiError } from './api.ts';
import type { GarminApi, GarminToken } from './api.ts';
import { FitError, fitFromDownload } from './fit.ts';
import { routeFromSamples } from './route.ts';
import type { ActivityRoute } from './route.ts';
import { computeStreamMetrics } from './streamMetrics.ts';
import type { StreamMetrics } from './streamMetrics.ts';

export const MAX_PER_SYNC = 4;
/** How far back the sessions without series are looked for, days. */
export const BACKLOG_DAYS = 120;
const MIN_DURATION_MIN = 5;
/** Below this the metrics of streamMetrics.ts mean nothing. */
const MIN_METRICS_MIN = 20;

export type WatchSource = 'garmin' | 'coros';
export type AnalysisStore = Pick<PlanningStore, 'saveActivityAnalysis'>;

export interface AnalysisCandidate {
  workoutId: UUID;
  activityId: string;
  sport: Sport;
  date: ISODate;
}

/** Pure: the sessions of that watch whose file is still to be read, newest first; the ones that failed go last, so that they never hold up the rest. */
export function analysisCandidates(workouts: readonly Workout[], source: WatchSource, limit: number = MAX_PER_SYNC): AnalysisCandidate[] {
  return workouts
    .filter((w) => {
      const c = w.completed;
      if (w.status !== 'completed' || w.sport === 'rest' || !c?.externalId || c.streamsAt) return false;
      // A COROS id says so itself: apps before §37 dropped the source when the athlete edited the session.
      if (c.source !== source && !(source === 'coros' && c.externalId.startsWith('coros:'))) return false;
      return (c.durationMin ?? w.durationMin) >= MIN_DURATION_MIN;
    })
    .sort((a, b) => (a.completed?.streamsTries ?? 0) - (b.completed?.streamsTries ?? 0) || (b.date + (b.startTime ?? '')).localeCompare(a.date + (a.startTime ?? '')))
    .slice(0, limit)
    .map((w) => ({ workoutId: w.id, activityId: w.completed?.externalId ?? '', sport: w.sport, date: w.date }));
}

/** The fields to merge: only what the summary (or an earlier reading, with the FTP of its day) did not give. */
export function analysisPatch(metrics: StreamMetrics, completed: CompletedData | null | undefined, nowIso: string): Partial<CompletedData> {
  const missing = Object.entries(metrics).filter(([key]) => completed?.[key as keyof StreamMetrics] == null);
  return { ...Object.fromEntries(missing), analyzedAt: completed?.analyzedAt ?? nowIso, streamsAt: nowIso };
}

export interface AnalysisInput {
  userId: UUID;
  source: WatchSource;
  workouts: readonly Workout[];
  thresholds?: Thresholds | null;
  nowIso: string;
  limit?: number;
  /** The file of an activity; null when the watch's cloud has none. */
  download: (activity: AnalysisCandidate) => Promise<Uint8Array | null>;
  /** True when asking for more files would fail the same way (key expired, quota spent). */
  isFinal: (error: unknown) => boolean;
}

export async function analyzeActivities(deps: { store: AnalysisStore; logger: Logger }, input: AnalysisInput): Promise<number> {
  let analysed = 0;
  for (const c of analysisCandidates(input.workouts, input.source, input.limit)) {
    const workout = input.workouts.find((w) => w.id === c.workoutId);
    const failed = () =>
      deps.store
        .saveActivityAnalysis(input.userId, c.workoutId, c.activityId, { streamsTries: (workout?.completed?.streamsTries ?? 0) + 1 }, null, null)
        .catch((error) => deps.logger.warn('activity failure not saved', { workout: c.workoutId, ...errorInfo(error) }));
    let metrics: StreamMetrics = {};
    let route: ActivityRoute | null = null;
    let series: ActivitySeries | null = null;
    try {
      const bytes = await input.download(c);
      if (bytes) {
        const file = await fitFromDownload(bytes);
        const minutes = workout?.completed?.durationMin ?? workout?.durationMin ?? 0;
        if ((c.sport === 'bike' || c.sport === 'run') && minutes >= MIN_METRICS_MIN) {
          metrics = computeStreamMetrics({ sport: c.sport, samples: file.samples, ftpW: input.thresholds?.ftpW });
        }
        route = routeFromSamples(file.samples);
        series = buildActivityStreams({ sport: c.sport, file, thresholds: input.thresholds });
      }
    } catch (error) {
      if (!(error instanceof FitError)) {
        deps.logger.warn('activity file failed', { source: input.source, activity: c.activityId, ...errorInfo(error) });
        if (input.isFinal(error)) break;
        await failed();
        continue;
      }
    }
    try {
      if (await deps.store.saveActivityAnalysis(input.userId, c.workoutId, c.activityId, analysisPatch(metrics, workout?.completed, input.nowIso), route, series)) analysed += 1;
    } catch (error) {
      deps.logger.warn('activity analysis not saved', { workout: c.workoutId, ...errorInfo(error) });
      await failed();
    }
  }
  return analysed;
}

export interface AnalysisDeps {
  api: GarminApi;
  store: AnalysisStore;
  logger: Logger;
}

export function analyzeGarminActivities(
  deps: AnalysisDeps,
  input: Omit<AnalysisInput, 'source' | 'download' | 'isFinal'> & { token: GarminToken },
): Promise<number> {
  return analyzeActivities(deps, {
    ...input,
    source: 'garmin',
    download: async ({ activityId }) => {
      try {
        return await deps.api.getBytes(`/download-service/files/activity/${encodeURIComponent(activityId)}`, input.token);
      } catch (error) {
        if (error instanceof GarminApiError && error.status === 404) return null;
        throw error;
      }
    },
    isFinal: (error) => error instanceof GarminApiError && (error.status === 401 || error.status === 429),
  });
}
