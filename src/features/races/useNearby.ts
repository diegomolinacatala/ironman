import { useMemo } from 'react';

import { useProfile, useRaceEvents, useRaces, useWorkouts } from '@/data/queries';
import { addDays } from '@/domain/dates';
import { HISTORY_DAYS, longestSessions, nearbyRaces, raceCities, tierToAsk, type NearbyRace, type RaceAthlete } from '@/domain/raceFit';
import type { ISODate, RaceTier, WeatherPlace } from '@/domain/types';

const NONE: never[] = [];

export interface Nearby {
  cities: WeatherPlace[];
  /** Every race in the athlete's cities or close to them, each with how it fits. */
  nearby: NearbyRace[];
  athlete: RaceAthlete | null;
  /** The distance to ask about, if any. */
  ask: RaceTier | null;
  isLoading: boolean;
  error: unknown;
  refetch: () => void;
}

/** Races near the athlete, with the same rules as the server's notices (domain/raceFit.ts). */
export function useNearby(today: ISODate): Nearby {
  const profile = useProfile().data ?? null;
  const events = useRaceEvents();
  const own = useRaces();
  const range = useMemo(() => ({ from: addDays(today, -HISTORY_DAYS), to: today }), [today]);
  const workouts = useWorkouts(range);
  const { data: list } = events;
  const { data: races } = own;
  const { data: sessions } = workouts;
  const found = useMemo(() => {
    const cities = raceCities(profile?.places, profile?.racePrefs, profile?.weatherPlace);
    const athlete: RaceAthlete | null = profile && {
      sports: profile.sports,
      level: profile.level,
      longest: longestSessions(sessions ?? NONE),
      races: races ?? NONE,
      prefs: profile.racePrefs,
    };
    const nearby = athlete ? nearbyRaces(list ?? NONE, cities, athlete, today) : NONE;
    // With the notices off there is nothing to ask.
    return { cities, athlete, nearby, ask: profile?.notificationPrefs.raceOpenings === false ? null : tierToAsk(nearby) };
  }, [profile, list, races, sessions, today]);
  return { ...found, isLoading: !profile || events.isLoading || own.isLoading || workouts.isLoading, error: events.error, refetch: () => void events.refetch() };
}
