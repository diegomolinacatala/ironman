import { useEffect, useMemo, useRef } from 'react';

import { useProfile, useRaces, useSetWorkoutScore, useWorkouts } from '@/data/queries';
import { addDays, startOfWeek } from '@/domain/dates';
import { workoutScore } from '@/domain/score';
import type { ISODate } from '@/domain/types';
import { prescriptionContext } from '@/features/coach/prescriptionContext';
import { logger } from '@/lib/logger';

/**
 * Keeps the nota of my sessions (`domain/score.ts`) stored next to them, so the feed and the
 * weekly league can show it to my friends. One place for every way a session gets done (by hand,
 * the watch, Apple Salud, Claude) and for a later RPE: whenever the stored nota of a session of
 * this week or the last differs from the computed one, it is saved.
 * shortcut: the nota exists once the athlete's own app has seen the session; move the scoring to
 * the server (mirror `review.ts`) if friends must see it before the athlete opens the app.
 */
export function useScoreSync(enabled: boolean, today: ISODate): void {
  const range = useMemo(() => ({ from: addDays(startOfWeek(today), -7), to: today }), [today]);
  const workouts = useWorkouts(range).data;
  const thresholds = useProfile().data?.thresholds;
  const races = useRaces().data;
  const { mutateAsync } = useSetWorkoutScore();
  const sent = useRef(new Set<string>());

  useEffect(() => {
    if (!enabled || !workouts || !races) return;
    const ctx = prescriptionContext(thresholds, races, today);
    for (const w of workouts) {
      const score = workoutScore(w, ctx.thresholds, { raceDistance: ctx.raceDistance });
      const key = `${w.id}:${score}`;
      if (score === null || w.completed?.score === score || sent.current.has(key)) continue;
      sent.current.add(key);
      mutateAsync({ id: w.id, score }).catch((error: unknown) => {
        sent.current.delete(key);
        logger.warn('score sync failed', error);
      });
    }
  }, [enabled, workouts, thresholds, races, today, mutateAsync]);
}
