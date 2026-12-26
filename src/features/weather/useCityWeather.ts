/**
 * The weather is on by itself for whoever has told their city («Sitios y tiempo»): locates the
 * cities that have no coordinates yet (the one chosen before, else the first result of the search) and keeps `weatherPlace` on the
 * city the athlete is in today (domain/whereabouts.ts). Mounted once by AppEffects.
 */
import { useEffect, useRef } from 'react';

import { useRepository } from '@/data/context';
import { useUpdateProfile } from '@/data/queries';
import type { Profile, ProfilePatch, TrainingPlace } from '@/domain/types';
import { cityOn } from '@/domain/whereabouts';
import { logger } from '@/lib/logger';
import { useToday } from '@/lib/useToday';

export const isLocated = (place: TrainingPlace): boolean => place.lat !== undefined && place.lon !== undefined;

export function useCityWeather(enabled: boolean, profile: Profile | null, tick: number): void {
  const repo = useRepository();
  const update = useUpdateProfile();
  const today = useToday();
  const busy = useRef(false);
  /** Cities the search did not find, or that failed: tried again when the app comes back. */
  const tried = useRef({ tick, names: new Set<string>() });

  useEffect(() => {
    if (!enabled || !profile?.places || busy.current) return;
    if (tried.current.tick !== tick) tried.current = { tick, names: new Set() };
    const { names } = tried.current;
    const { home, away } = profile.places;
    const pending = [home, away].filter((p): p is TrainingPlace => p !== null && !isLocated(p) && !names.has(p.name));
    const city = cityOn(profile, today);
    const stored = profile.weatherPlace;
    const moved = city !== null && (stored?.name !== city.name || stored.lat !== city.lat || stored.lon !== city.lon);

    const run = async (): Promise<ProfilePatch | null> => {
      if (moved) return { weatherPlace: city };
      for (const { name } of pending) {
        names.add(name);
        // The weather city chosen by hand in an older version, when it is this one, is better than the first result.
        const found = stored && stored.name.toLowerCase() === name.toLowerCase() ? stored : (await repo.searchWeatherPlaces?.(name))?.[0];
        if (!found) continue;
        // Read again: the athlete may have changed their cities, or chosen one on Hoy, meanwhile.
        const now = (await repo.getMyProfile())?.places;
        if (!now) return null;
        const locate = (p: TrainingPlace): TrainingPlace => (p.name === name && !isLocated(p) ? { ...p, lat: found.lat, lon: found.lon } : p);
        return { places: { ...now, home: locate(now.home), away: now.away ? locate(now.away) : null } };
      }
      return null;
    };
    if (!moved && pending.length === 0) return;
    // One write at a time; the profile it leaves runs this again for whatever is still missing.
    busy.current = true;
    run()
      .then((patch) => {
        busy.current = false;
        return patch ? update.mutateAsync(patch) : null;
      })
      .catch((error: unknown) => {
        busy.current = false;
        logger.info('weather city not synced', error);
      });
  }, [enabled, profile, today, tick]); // eslint-disable-line react-hooks/exhaustive-deps
}
