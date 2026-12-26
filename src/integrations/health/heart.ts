/**
 * The heart rate along the sessions that came from Apple Salud (docs/ARCHITECTURE.md §37), read with the
 * permission already granted for their mean. Pace, power and route would need permissions of their own:
 * those only come from the file of a watch.
 */
import type { Repository } from '@/data/repository';
import { buildActivityStreams } from '@/domain/activityStreams';
import type { DateRange } from '@/domain/types';
import { logger } from '@/lib/logger';

import type { HealthActivity } from './importer';

/** Watches write the pulse to Salud every few seconds, some every minute; a longer hole is a pause. */
const MAX_GAP_S = 90;

export interface HeartSample {
  at: Date;
  bpm: number;
}

type HeartRepo = Pick<Repository, 'listWorkouts' | 'getMyProfile' | 'saveWorkoutHeart'>;

/** Reads each session of the range once; one that fails stays waiting for the next sync. */
export async function saveHeartSeries(
  repo: HeartRepo,
  activities: readonly HealthActivity[],
  range: DateRange,
  read: (activity: HealthActivity) => Promise<HeartSample[]>,
): Promise<void> {
  const waiting = (await repo.listWorkouts(range)).flatMap((w) => {
    const c = w.completed;
    const activity = w.status === 'completed' && c?.source === 'healthkit' && !c.streamsAt ? activities.find((a) => a.uuid === c.externalId) : undefined;
    return activity?.avgHr ? [{ w, activity }] : [];
  });
  if (waiting.length === 0) return;
  const thresholds = (await repo.getMyProfile())?.thresholds;
  for (const { w, activity } of waiting) {
    try {
      const samples = (await read(activity)).map(({ at, bpm }) => ({ t: Math.round(at.getTime() / 1000), hr: Math.round(bpm) }));
      const built = buildActivityStreams({ sport: w.sport, file: { samples }, thresholds, maxGapS: MAX_GAP_S });
      if (built?.heart) await repo.saveWorkoutHeart(w.id, built.streams.stepS, built.heart);
    } catch (error) {
      logger.warn('healthkit: heart rate of a session failed', error);
    }
  }
}
