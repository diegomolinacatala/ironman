import { addDays, startOfWeek } from '@/domain/dates';
import { PLACES_SUMMARY, replanForPlaces } from '@/domain/placesReplan';
import type { ISODate, Profile } from '@/domain/types';
import { useBusyBlocks, useCreateProposal, useJointSessions, useLifeEvents, useProposals, useRaces, useSetProposalStatus, useWorkouts } from '@/data/queries';
import { showNotice } from '@/features/social/confirm';
import { logger } from '@/lib/logger';

const EVENTS_BACK_DAYS = 14;

/**
 * After the Wednesday answer or another city on Hoy: the planned sessions of the next seven days fitted to the gear of each day's place
 * (`replanForPlaces`), stored as a pending proposal that Hoy shows in its banners for review.
 * Nothing is applied here. Gives the id of the proposal, null when nothing changes.
 */
export function usePlacesReplan(today: ISODate): { run: (profile: Profile) => Promise<string | null> } {
  const range = { from: today, to: addDays(today, 6) };
  const workouts = useWorkouts(range);
  const busyBlocks = useBusyBlocks(range);
  const joint = useJointSessions(range);
  const lifeEvents = useLifeEvents({ from: addDays(today, -EVENTS_BACK_DAYS), to: range.to });
  const races = useRaces();
  const create = useCreateProposal();
  const pending = useProposals('pending');
  const setStatus = useSetProposalStatus();

  const run = async (profile: Profile): Promise<string | null> => {
    try {
      // The one for the previous answer or city no longer applies.
      const stale = (pending.data ?? []).filter((p) => p.source === 'rules' && p.summary.startsWith(PLACES_SUMMARY));
      await Promise.all(stale.map((p) => setStatus.mutateAsync({ id: p.id, status: 'discarded' })));
      const result = replanForPlaces({
        today,
        weekWorkouts: workouts.data ?? [],
        profile,
        busyBlocks: busyBlocks.data ?? [],
        lifeEvents: lifeEvents.data ?? [],
        jointSessions: joint.data ?? [],
        races: races.data ?? [],
      });
      if (result.changes.length === 0) {
        if (result.notes) showNotice('Tienes una quedada', result.notes.join(' '));
        return null;
      }
      const proposal = await create.mutateAsync({ kind: 'replan', source: 'rules', weekStart: startOfWeek(today), summary: result.summary, changes: result.changes });
      return proposal.id;
    } catch (error) {
      logger.warn('places replan failed', error);
      return null;
    }
  };

  return { run };
}
