import { router } from 'expo-router';
import { useState } from 'react';

import { addDays, startOfWeek, weekRange } from '@/domain/dates';
import type { Readiness } from '@/domain/readiness';
import { REPLAN_WINDOW_DAYS, replanForReadiness } from '@/domain/replanner';
import type { ISODate } from '@/domain/types';
import { useBusyBlocks, useCreateProposal, useJointSessions, useLifeEvents, useProfile, useRaces, useWorkouts } from '@/data/queries';
import { errorMessage, logger } from '@/lib/logger';

import { LIFE_EVENT_LOOKBACK_DAYS } from '../events/lifeEventLookback';

/**
 * "Ajustar hoy" on an amber or red check-in: re-plans today's sessions within the current week
 * (red: move or ≤ 45' in Z1; amber: move or cut quality, shorten long ones) and opens the
 * proposal to review. Nothing changes until it is applied there.
 */
export function useAdjustToday(date: ISODate): {
  run: (readiness: Readiness) => Promise<void>;
  busy: boolean;
  message: string | null;
} {
  const weekStart = startOfWeek(date);
  const week = weekRange(weekStart);
  // The re-planner looks at today..today+6 and searches a few days further: load from this week's Monday
  // (its completed sessions count for the weekly load) to today + 13, as the event re-plan does.
  const range = { from: week.from, to: addDays(date, REPLAN_WINDOW_DAYS * 2 - 1) };
  const workouts = useWorkouts(range);
  const busyBlocks = useBusyBlocks(range);
  // Events that ended up to three weeks before still restrict it (cardiac block and return, illness, injuries).
  const lifeEvents = useLifeEvents({ from: addDays(weekStart, -LIFE_EVENT_LOOKBACK_DAYS), to: range.to });
  const profile = useProfile();
  const joint = useJointSessions(range);
  const races = useRaces();
  const create = useCreateProposal();
  const [message, setMessage] = useState<string | null>(null);

  const run = async (readiness: Readiness) => {
    if (!profile.data) {
      setMessage('Completa tu perfil para poder ajustar el plan.');
      return;
    }
    setMessage(null);
    try {
      const result = replanForReadiness({
        today: date,
        weekWorkouts: workouts.data ?? [],
        profile: profile.data,
        busyBlocks: busyBlocks.data ?? [],
        jointSessions: joint.data ?? [],
        races: races.data ?? [],
        lifeEvents: lifeEvents.data ?? [],
        readiness,
      });
      if (result.changes.length === 0) {
        setMessage(result.summary || 'Hoy no tienes nada que ajustar. Escucha a tu cuerpo y ve suave.');
        return;
      }
      const proposal = await create.mutateAsync({
        kind: 'replan',
        source: 'rules',
        weekStart,
        summary: result.summary,
        changes: result.changes,
      });
      router.replace(`/proposal/${proposal.id}`);
    } catch (error) {
      logger.warn('adjust today failed', error);
      setMessage(errorMessage(error, 'No se pudo ajustar el plan. Inténtalo de nuevo.'));
    }
  };

  return { run, busy: create.isPending || workouts.isLoading, message };
}
