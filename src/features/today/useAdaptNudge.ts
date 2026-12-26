import { router } from 'expo-router';
import { useEffect, useState } from 'react';

import { addDays, startOfWeek } from '@/domain/dates';
import { computeReadiness } from '@/domain/readiness';
import { replanForReadiness, replanMissed } from '@/domain/replanner';
import { replanForStressSleep } from '@/domain/replanStressSleep';
import type { ISODate } from '@/domain/types';
import {
  useBusyBlocks,
  useCheckins,
  useCreateProposal,
  useJointSessions,
  useLifeEvents,
  useMetrics,
  useProfile,
  useProposals,
  useRaces,
  useWorkouts,
} from '@/data/queries';
import { errorMessage, logger } from '@/lib/logger';
import { readJson, writeJson } from '@/lib/storage';

import { LIFE_EVENT_LOOKBACK_DAYS } from '../events/lifeEventLookback';
import { stressSleepFrom, stressSleepRanges, STRESS_SLEEP_METRICS_DAYS } from '../stress/useStressSleep';
import { adaptNudge, MISSED_LOOKBACK_DAYS, RETURN_LOOKBACK_DAYS, type AdaptNudge } from './adaptNudge';
import { setPendingFlags, usePendingFlags } from './pendingFlags';

const DISMISSED_KEY = 'rti.adapt.dismissed.v1';
/** How long the «nothing to change» sentence stays on Hoy. */
const NOTE_MS = 4000;
/** Readiness reads ~28 days; the stress-and-sleep signal its baseline + 3 nights. */
const METRICS_DAYS = Math.max(30, STRESS_SLEEP_METRICS_DAYS);

interface Dismissed {
  date: ISODate;
  keys: string[];
}

/**
 * Hoy's own adaptation offer (see `adaptNudge`): the nudge to show, and `run` to turn it into a
 * re-plan proposal (today eased, or the missed key session placed again) that opens for review.
 * "Ahora no" hides it for the day (the way back after a week away, for good).
 */
export function useAdaptNudge(today: ISODate, checkinDone: boolean): {
  nudge: AdaptNudge | null;
  run: () => Promise<void>;
  dismiss: () => void;
  busy: boolean;
  message: string | null;
} {
  const range = { from: addDays(today, -MISSED_LOOKBACK_DAYS - 1), to: addDays(today, 6) };
  const workouts = useWorkouts({ from: addDays(today, -RETURN_LOOKBACK_DAYS), to: range.to });
  const metrics = useMetrics({ from: addDays(today, -METRICS_DAYS), to: today });
  // Today's check-in for the readiness, the last three days' for the stress-and-sleep signal.
  const checkins = useCheckins(stressSleepRanges(today).checkins);
  const profile = useProfile();
  const busyBlocks = useBusyBlocks(range);
  const lifeEvents = useLifeEvents({ from: addDays(today, -LIFE_EVENT_LOOKBACK_DAYS), to: range.to });
  const joint = useJointSessions(range);
  const races = useRaces();
  const proposals = useProposals('pending');
  const create = useCreateProposal();
  const flags = usePendingFlags();
  const [dismissed, setDismissed] = useState<string[]>([]);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    void readJson<Dismissed | null>(DISMISSED_KEY, null).then((stored) => {
      if (live && stored?.date === today) setDismissed(stored.keys);
    });
    return () => {
      live = false;
    };
  }, [today]);

  const loading = workouts.isLoading || metrics.isLoading || proposals.isLoading || lifeEvents.isLoading || races.isLoading || !flags;
  const todayCheckin = checkins.data?.find((c) => c.date === today) ?? null;
  const readiness = metrics.data ? computeReadiness({ today, checkin: todayCheckin, metrics: metrics.data }) : null;
  const stressSleep = stressSleepFrom(today, metrics.data, checkins.data, lifeEvents.data);
  const nudge = loading
    ? null
    : adaptNudge({
        today,
        readiness,
        checkinDone,
        workouts: workouts.data ?? [],
        pendingProposals: proposals.data?.length ?? 0,
        dismissed,
        stressSleep,
        lifeEvents: lifeEvents.data,
        races: races.data,
        returnAnswered: flags.returnAnswered,
      });

  // «No hace falta cambiar nada» is said once and let go; an error keeps its button (the nudge is still there).
  const hasNudge = nudge != null;
  useEffect(() => {
    if (!message || hasNudge) return;
    const timer = setTimeout(() => setMessage(null), NOTE_MS);
    return () => clearTimeout(timer);
  }, [message, hasNudge]);

  const dismiss = () => {
    if (!nudge) return;
    if (nudge.kind === 'return') {
      setPendingFlags({ returnAnswered: today });
      return;
    }
    const keys = [...dismissed, nudge.key];
    setDismissed(keys);
    void writeJson(DISMISSED_KEY, { date: today, keys } satisfies Dismissed);
  };

  const run = async () => {
    if (!nudge || !profile.data) return;
    setMessage(null);
    const input = {
      today,
      // The longer look back is only for finding the last session.
      weekWorkouts: (workouts.data ?? []).filter((w) => w.date >= range.from),
      profile: profile.data,
      busyBlocks: busyBlocks.data ?? [],
      lifeEvents: lifeEvents.data ?? [],
      jointSessions: joint.data ?? [],
      races: races.data ?? [],
    };
    try {
      const result =
        nudge.kind === 'stress'
          ? replanForStressSleep({ ...input, signal: nudge.signal })
          : nudge.kind === 'readiness' && readiness
            ? replanForReadiness({ ...input, readiness })
            : replanMissed({
                ...input,
                missed: nudge.kind === 'missed' ? nudge.workouts : [],
                ...(nudge.kind === 'return' ? { gapDays: nudge.gapDays } : {}),
              });
      if (result.changes.length === 0) {
        setMessage(result.summary || 'No hace falta cambiar nada.');
        dismiss();
        return;
      }
      const proposal = await create.mutateAsync({ kind: 'replan', source: 'rules', weekStart: startOfWeek(today), summary: result.summary, changes: result.changes });
      if (nudge.kind === 'return') dismiss();
      router.push(`/proposal/${proposal.id}`);
    } catch (error) {
      logger.warn('adapt nudge failed', error);
      setMessage(errorMessage(error, 'No se pudo preparar el cambio. Inténtalo de nuevo.'));
    }
  };

  return { nudge, run, dismiss, busy: create.isPending, message };
}
