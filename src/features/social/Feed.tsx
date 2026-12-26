/** Pieces of «Actividad» in Juntos: the sports filter, the week we share and the end of the list. */
import { ScrollView, StyleSheet, View } from 'react-native';

import { useFeedPages, useWeekStandings } from '@/data/queries';
import { startOfWeek } from '@/domain/dates';
import { sportLabel } from '@/domain/labels';
import type { ISODate, Sport } from '@/domain/types';
import { errorMessage } from '@/lib/logger';
import { Button, Chip, ErrorNotice, Loading, ProgressBar, Text, gutter, space } from '@/ui';

import { teamWeek } from './postModel';

const FILTERS: readonly Sport[] = ['swim', 'bike', 'run', 'strength'];

export function SportFilter({ value, onChange }: { value: Sport | null; onChange: (sport: Sport | null) => void }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.bleed} contentContainerStyle={styles.chips}>
      <Chip label="Todo" selected={value === null} onPress={() => onChange(null)} />
      {FILTERS.map((sport) => (
        <Chip key={sport} label={sportLabel(sport)} selected={value === sport} onPress={() => onChange(sport)} />
      ))}
    </ScrollView>
  );
}

/** What my friends and I have done of this week's plans, all together. */
export function TeamWeek({ today }: { today: ISODate }) {
  const standings = useWeekStandings(startOfWeek(today), 1).data;
  const { done, due } = teamWeek(standings ?? [], startOfWeek(today));
  if (due === 0) return null;
  return (
    <View style={styles.team}>
      <View style={styles.teamLine}>
        <Text variant="bodyStrong" style={styles.flex}>
          Esta semana, entre todos
        </Text>
        <Text variant="callout" color="textMuted">
          {done} de {due} sesiones
        </Text>
      </View>
      <ProgressBar value={done / due} accessibilityLabel={`${done} de ${due} sesiones hechas entre todos`} />
    </View>
  );
}

/** Under the last card: loading, what failed, nothing yet, or the end. */
export function FeedFooter({ feed, empty, sport, onAll }: { feed: ReturnType<typeof useFeedPages>; empty: boolean; sport: Sport | null; onAll: () => void }) {
  if (feed.isLoading || feed.isFetchingNextPage) return <Loading label="Cargando actividad" />;
  if (feed.error) {
    return (
      <ErrorNotice
        message={errorMessage(feed.error, 'No se ha podido cargar la actividad.')}
        onRetry={() => void (feed.isFetchNextPageError ? feed.fetchNextPage() : feed.refetch())}
      />
    );
  }
  if (feed.hasNextPage) return null;
  return (
    <View style={styles.end}>
      <Text variant="callout" color="textMuted">
        {!empty ? 'No hay más' : sport ? `Nada de ${sportLabel(sport).toLowerCase()}` : 'Aún no hay entrenos'}
      </Text>
      {empty && sport ? <Button label="Ver todo" variant="ghost" onPress={onAll} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bleed: { marginHorizontal: -gutter },
  chips: { gap: space.sm, paddingHorizontal: gutter, paddingVertical: 5 },
  team: { gap: space.sm },
  teamLine: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', gap: space.sm },
  flex: { flexGrow: 1 },
  end: { alignItems: 'center', paddingVertical: space.lg },
});
