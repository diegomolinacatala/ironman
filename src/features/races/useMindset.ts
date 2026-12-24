import { usePathname } from 'expo-router';
import { useMemo } from 'react';

import { useRaces } from '@/data/queries';
import type { ISODate, Race, Workout } from '@/domain/types';
import { useEntryPrompt } from '@/features/accessory/useEntryPrompt';
import { usePendingFlags } from '@/features/today/pendingFlags';

import { isImportantRace, MINDSET_ROUTE, mindsetDue, mindsetHref, mindsetKey } from './mindsetModel';

const HOME_PATH = '/today';
/** After the questions (750 ms), the morning check-in (900) and Monday's podium (1600): each waits for Hoy to be back. */
const OPEN_DELAY_MS = 2200;

/** Important races whose mental preparation is not done on this device, soonest first. Empty until that is known. */
export function useMindsetRaces(): Race[] {
  const races = useRaces().data;
  const done = usePendingFlags();
  return useMemo(
    () => (done ? (races ?? []).filter((r) => isImportantRace(r) && !(mindsetKey(r) in (done.mindset ?? {}))).sort((a, b) => a.date.localeCompare(b.date)) : []),
    [races, done],
  );
}

/**
 * From the day before an important race, opens its mental preparation every time the app is entered, until it is
 * finished. Not after the race: a session already done on race day.
 */
export function useMindsetPrompt(today: ISODate, todayWorkouts: readonly Workout[]): void {
  const pathname = usePathname();
  const raced = todayWorkouts.some((w) => w.status === 'completed');
  const race = useMindsetRaces().find((r) => mindsetDue(r, today) && !(raced && r.date === today));
  useEntryPrompt(MINDSET_ROUTE, race ? mindsetHref(race) : MINDSET_ROUTE, race !== undefined && pathname === HOME_PATH, OPEN_DELAY_MS);
}
