import { router, usePathname } from 'expo-router';
import { useEffect, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { useWeekStandings } from '@/data/queries';
import { weekdayOf } from '@/domain/dates';
import { buildLeague, type LeagueEntry } from '@/domain/score';
import type { ISODate, UUID } from '@/domain/types';
import { setPendingFlags, usePendingFlags } from '@/features/today/pendingFlags';
import { Card, Section, space } from '@/ui';

import { LEAGUE_ROUTE, LEAGUE_WEEKS, leagueWeek, podiumOf } from './leagueModel';
import { Podium } from './Podium';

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
/** After the morning ritual's own delay, so that one wins and the podium waits for Hoy to be back. */
const OPEN_DELAY_MS = 1600;

/**
 * Opens the podium by itself the first time the athlete is on Hoy on a Monday (once per week:
 * `pendingFlags.leagueSeen`). Only over Hoy: another screen, or the morning sheet, goes first.
 */
export function useMondayRanking(today: ISODate): void {
  const entries = useLeague(today);
  const flags = usePendingFlags();
  const pathname = usePathname();
  const week = leagueWeek(today);
  const due = flags !== null && flags.leagueSeen !== week && onToday(entries, today) && pathname === HOME_PATH;

  useEffect(() => {
    if (!due) return undefined;
    const timer = setTimeout(() => {
      setPendingFlags({ leagueSeen: week });
      router.push(LEAGUE_ROUTE);
    }, OPEN_DELAY_MS);
    return () => clearTimeout(timer);
  }, [due, week]);
}

/** Juntos: last week's podium, standing still. The whole ranking is one tap away. */
export function LeaguePodium({ today, myId }: { today: ISODate; myId: UUID | null }) {
  const entries = useLeague(today);
  const { steps } = podiumOf(entries, myId);
  if (entries.length < 2 || steps.length === 0) return null;
  return (
    <Section title="Ranking de la semana" action={{ label: 'Ver', onPress: () => router.push(LEAGUE_ROUTE) }}>
      <Card padding={0}>
        <View style={styles.podium}>
          <Podium steps={steps} myId={myId} isCompact />
        </View>
      </Card>
    </Section>
  );
}

const styles = StyleSheet.create({
  podium: { paddingHorizontal: space.lg, paddingTop: space.lg },
});
