import { router, usePathname } from 'expo-router';
import { useEffect, useMemo } from 'react';

import { useWeekStandings } from '@/data/queries';
import { weekdayOf } from '@/domain/dates';
import { buildLeague, type LeagueEntry } from '@/domain/score';
import type { ISODate } from '@/domain/types';
import { setPendingFlags, usePendingFlags } from '@/features/today/pendingFlags';
import { claimEntry, useEntry } from '@/lib/entry';
import { List, ListRow } from '@/ui';

import { LEAGUE_ROUTE, LEAGUE_WEEKS, leagueWeek } from './leagueModel';

/** Last week's league among me and my friends (empty while loading or on a backend without it). */
export function useLeague(today: ISODate): LeagueEntry[] {
  const week = leagueWeek(today);
  const standings = useWeekStandings(week, LEAGUE_WEEKS).data;
  return useMemo(() => buildLeague(standings ?? [], week), [standings, week]);
}

/** The ranking is a Monday thing: with at least one friend in it. */
function onToday(entries: readonly LeagueEntry[], today: ISODate): boolean {
  return weekdayOf(today) === 0 && entries.length >= 2;
}

const HOME_PATH = '/today';
/** After the morning ritual's own delay, so that one wins and the podium waits for the next time the app is entered. */
const OPEN_DELAY_MS = 1600;

/**
 * Opens the podium by itself the first time the athlete is on Hoy on a Monday (once per week:
 * `pendingFlags.leagueSeen`). Only over Hoy: another screen, or the morning sheet, goes first.
 */
export function useMondayRanking(today: ISODate): void {
  const entries = useLeague(today);
  const flags = usePendingFlags();
  const pathname = usePathname();
  const entry = useEntry();
  const week = leagueWeek(today);
  const due = flags !== null && flags.leagueSeen !== week && onToday(entries, today) && pathname === HOME_PATH;

  useEffect(() => {
    if (!due) return undefined;
    const timer = setTimeout(() => {
      if (!claimEntry()) return;
      setPendingFlags({ leagueSeen: week });
      router.push(LEAGUE_ROUTE);
    }, OPEN_DELAY_MS);
    return () => clearTimeout(timer);
  }, [due, week, entry]);
}

/** Juntos, Mondays only: the way back to the podium once it has been closed. */
export function LeagueRow({ today }: { today: ISODate }) {
  const entries = useLeague(today);
  if (!onToday(entries, today)) return null;
  return (
    <List>
      <ListRow icon="trophy" title="Ranking de la semana" subtitle="Cómo quedó la semana pasada" onPress={() => router.push(LEAGUE_ROUTE)} showChevron />
    </List>
  );
}
