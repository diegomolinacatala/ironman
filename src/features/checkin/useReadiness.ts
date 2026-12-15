import { useMemo } from 'react';

import { addDays } from '@/domain/dates';
import { computeReadiness, type Readiness } from '@/domain/readiness';
import type { DailyCheckin, DailyMetrics, ISODate } from '@/domain/types';
import { useCheckins, useMetrics } from '@/data/queries';

const BASELINE_DAYS = 29;

export interface TodayReadiness {
  checkin: DailyCheckin | null;
  /** Null without today's check-in. */
  readiness: Readiness | null;
  metrics: readonly DailyMetrics[];
  isLoading: boolean;
}

/** Readiness of `date` from its check-in and the 29 days of watch metrics before it. */
export function useReadiness(date: ISODate): TodayReadiness {
  const checkins = useCheckins({ from: date, to: date });
  const metrics = useMetrics({ from: addDays(date, -(BASELINE_DAYS - 1)), to: date });
  const checkin = (checkins.data ?? []).find((c) => c.date === date) ?? null;
  const rows = metrics.data;
  const readiness = useMemo(
    () => (checkin ? computeReadiness({ today: date, checkin, metrics: rows ?? [] }) : null),
    [checkin, date, rows],
  );
  return { checkin, readiness, metrics: rows ?? [], isLoading: checkins.isLoading };
}
