import { useMemo } from 'react';

import { useProfile, useRideFits, useRideRoutes, useWorkouts } from '@/data/queries';
import { RepositoryError } from '@/data/repository';
import { addDays, todayISO } from '@/domain/dates';
import { bestRides, rideKm, ridePace, rideSession, type RideFit, type RideSession } from '@/domain/rideRoutes';
import type { RideRoutesRequest, Workout } from '@/domain/types';
import { bikeModeOf, cityOn, placeOn } from '@/domain/whereabouts';
import { useAthleteTargets } from '@/features/workouts/useAthleteTargets';
import { errorMessage } from '@/lib/logger';

import { useUsualStart } from './usualStart';

export interface RideProposals {
  /** 'none': not a ride to go out for (or the server does not know how yet): nothing is shown. */
  state: 'none' | 'searching' | 'no_place' | 'error' | 'ready';
  session: RideSession | null;
  /** Best first; empty when no ride lasts what the session does. */
  rides: RideFit[];
  /** City they start from. */
  from: string;
  /** They set off near where the athlete usually does, not from the centre. */
  usual: boolean;
  /** Their recorded rides do set off from one place, so they can choose it. */
  habit: boolean;
  error: string | null;
  /** null when trying again now would not help. */
  retry: (() => void) | null;
}

const PAST_DAYS = 90;
/** When nothing suits, a shorter set is looked at too: in a big city the lights eat the time. */
const SHORTER_KM = 10;
const MIN_KM = 20;

/** Rides near the athlete for a planned session: asks for them, fits the session to each one and keeps the best. */
export function useRideProposals(workout: Workout): RideProposals {
  const today = todayISO();
  const profile = useProfile().data ?? null;
  const { thresholds, raceDistance } = useAthleteTargets();
  const [usual] = useUsualStart();
  const past = useWorkouts({ from: addDays(today, -PAST_DAYS), to: today });
  const level = profile?.level ?? null;
  const indoors = useMemo(() => {
    const place = profile ? placeOn(profile, workout.date) : null;
    return place !== null && !['outdoor', 'either'].includes(bikeModeOf(place.gear));
  }, [profile, workout.date]);
  const ready = profile !== null && !past.isLoading && !indoors && usual !== null && workout.status === 'planned' && workout.date >= today;

  const session = useMemo(() => (ready ? rideSession(workout, { thresholds, raceDistance, level }) : null), [ready, workout, thresholds, raceDistance, level]);
  const pace = useMemo(() => (session ? ridePace(past.data ?? [], { thresholds, raceDistance, level }, today) : null), [session, past.data, thresholds, raceDistance, level, today]);
  const km = session && pace ? rideKm(session, pace) : 0;
  const request: RideRoutesRequest | null = session ? { date: workout.date, km, hilly: session.climbs, usual: usual === true } : null;
  const city = profile ? cityOn(profile, workout.date) : null;
  const place = city ? `${city.lat},${city.lon}` : '';

  const routes = useRideRoutes(request, place);
  const fits = useRideFits(routes, session, pace);
  const nothing = fits.data !== undefined && fits.data.every((f) => f.verdict === 'poor');
  const wantsMore = request !== null && nothing && km - SHORTER_KM >= MIN_KM;
  const more = useRideRoutes(wantsMore ? { ...request, km: km - SHORTER_KM } : null, place);
  const moreFits = useRideFits(more, session, pace);
  const rides = useMemo(() => bestRides([...(fits.data ?? []), ...(moreFits.data ?? [])]), [fits.data, moreFits.data]);

  // A search that fails half way keeps its last answer («building»): only a finished one hides the error.
  const failed = routes.data?.status === 'ready' ? fits.error : routes.error;
  const start = routes.data?.start;
  const again = failed instanceof RepositoryError && failed.code === 'rate_limited' ? null : () => void (failed === fits.error ? fits : routes).refetch();
  const base = { session, rides, from: start?.name ?? '', usual: start?.usual ?? false, habit: start?.habit ?? false, error: null, retry: again };
  if (!session || (failed instanceof RepositoryError && failed.code === 'not_found')) return { ...base, state: 'none' };
  if (failed) return { ...base, state: 'error', error: errorMessage(failed) };
  if (routes.data?.status === 'no_place') return { ...base, state: 'no_place' };
  // The shorter set is a bonus: if it fails, what there is is shown.
  const looking = fits.data === undefined || (wantsMore && !more.error && !moreFits.error && moreFits.data === undefined);
  return { ...base, state: looking ? 'searching' : 'ready' };
}
