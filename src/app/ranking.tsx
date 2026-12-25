import { useEffect } from 'react';

import { useAuth } from '@/data/context';
import { useLeague } from '@/features/social/LeagueSection';
import { groupLine, leagueRow, leagueWeek, myPlaceLine, podiumOf } from '@/features/social/leagueModel';
import { Podium } from '@/features/social/Podium';
import { setPendingFlags, usePendingFlags } from '@/features/today/pendingFlags';
import { closeModal } from '@/features/workouts/ModalClose';
import { claimEntry } from '@/lib/entry';
import { useToday } from '@/lib/useToday';
import { Avatar, Button, EmptyState, List, ListRow, Screen, Section, Text } from '@/ui';

/**
 * /ranking: last week's podium among me and my friends, full screen. Opens by itself on Mondays
 * (`useMondayRanking` on Hoy), from the Monday notification and from Juntos. Points are relative
 * to each one's own plan (`domain/score.ts`).
 */
export default function RankingScreen() {
  const myId = useAuth().session?.userId ?? null;
  const today = useToday();
  const entries = useLeague(today);
  // Opened from its notification or from Juntos, it is seen: Hoy does not open it again by itself this week.
  // Only once the flags are read: writing before would drop the stored ones (`setPendingFlags`).
  const week = leagueWeek(today);
  const known = usePendingFlags() !== null;
  useEffect(() => {
    if (!known) return;
    claimEntry();
    setPendingFlags({ leagueSeen: week });
  }, [known, week]);
  const { steps, rest, mine } = podiumOf(entries, myId);
  const group = groupLine(entries);
  const close = <Button label="Cerrar" size="lg" fullWidth onPress={closeModal} />;

  if (steps.length === 0) {
    return (
      <Screen title="Ranking de la semana" footer={close}>
        <EmptyState title="Nadie llegó al mínimo" message="Esta semana vuelve a empezar de cero para todos." />
      </Screen>
    );
  }
  return (
    <Screen title="Ranking de la semana" footer={close}>
      <Podium steps={steps} myId={myId} />
      {mine ? (
        <List>
          <ListRow left={<Avatar name={mine.profile.displayName || mine.profile.username} photo={mine.profile.avatarUrl} size={36} />} title={myPlaceLine(mine, entries)} subtitle={leagueRow(mine, myId).subtitle} value={mine.status === 'ranked' ? `${mine.points} pts` : undefined} />
        </List>
      ) : null}
      <Section title="Todos" info="league">
        <List inset={68}>
          {[...steps, ...rest].map((e) => {
            const row = leagueRow(e, myId);
            return <ListRow key={e.profile.id} left={<Avatar name={e.profile.displayName || e.profile.username} photo={e.profile.avatarUrl} size={36} />} title={row.title} subtitle={row.subtitle} value={row.value} />;
          })}
        </List>
        <Text variant="caption" color="textMuted">
          {[group, 'Una lesión o enfermedad registrada no penaliza.'].filter(Boolean).join('. ')}
        </Text>
      </Section>
    </Screen>
  );
}
