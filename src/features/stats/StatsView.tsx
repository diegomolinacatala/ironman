/**
 * Estadísticas: a rewind of a natural week, month or year (not the last 7 / 30 / 365 days).
 * Scope switch, the period with arrows, then the cards. The period lives in state; it starts
 * on the current one.
 */
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useRaces, useWorkouts } from '@/data/queries';
import { isCurrentPeriod, periodFor, periodStats, shiftPeriod, type StatsScope } from '@/domain/periodStats';
import type { ISODate } from '@/domain/types';
import { EmptyState, ErrorNotice, IconButton, Segmented, SkeletonBlocks, Text, sectionGap, space } from '@/ui';
import { errorMessage } from '@/lib/logger';

import { SCOPE_OPTIONS } from './statsModel';
import {
  ConsistencyCard,
  DisciplinesCard,
  HeroCard,
  IntensityCard,
  EasyRunsCard,
  RecordsCard,
  TimelineCard,
  TotalsCard,
} from './StatsCards';

export function StatsView({ today }: { today: ISODate }) {
  const [scope, setScope] = useState<StatsScope>('month');
  const [anchor, setAnchor] = useState<ISODate>(today);
  const period = periodFor(scope, anchor);
  const previous = shiftPeriod(period, -1);
  const current = isCurrentPeriod(period, today);
  // One query: this period and the one before it (for «más que noviembre»).
  const workouts = useWorkouts({ from: previous.from, to: period.to });
  // Race pace counts at the zone of the race it prepares (domain/periodStats racePaceZone).
  const races = useRaces();
  const stats = useMemo(
    () => (workouts.data ? periodStats(periodFor(scope, anchor), workouts.data, today, races.data ?? []) : null),
    [workouts.data, races.data, scope, anchor, today],
  );

  const move = (delta: number) => setAnchor(shiftPeriod(period, delta).from);

  return (
    <View style={styles.root}>
      <Segmented<StatsScope>
        accessibilityLabel="Periodo de las estadísticas"
        options={SCOPE_OPTIONS}
        value={scope}
        onChange={(next) => {
          setScope(next);
          setAnchor(current ? today : period.from);
        }}
      />
      <View style={styles.periodRow}>
        <IconButton icon="chevronLeft" accessibilityLabel={`Anterior: ${previous.label}`} onPress={() => move(-1)} />
        <Text variant="title" align="center" style={styles.periodLabel} accessibilityRole="header">
          {period.label}
        </Text>
        <IconButton
          icon="chevronRight"
          accessibilityLabel={`Siguiente: ${shiftPeriod(period, 1).label}`}
          onPress={() => move(1)}
          disabled={current || period.from > today}
        />
      </View>

      {workouts.isError ? <ErrorNotice message={errorMessage(workouts.error)} onRetry={() => void workouts.refetch()} /> : null}
      {workouts.isLoading ? <SkeletonBlocks label="Calculando tus estadísticas" shape="chart" /> : null}
      {stats && !stats.hasData ? (
        <EmptyState title={current ? 'Aún no hay entrenos en este periodo.' : 'Sin entrenos en este periodo.'} />
      ) : null}

      {stats?.hasData ? (
        <View style={styles.cards}>
          <HeroCard stats={stats} previous={previous} />
          <ConsistencyCard stats={stats} />
          <DisciplinesCard stats={stats} />
          <IntensityCard stats={stats} />
          <TimelineCard stats={stats} />
          <EasyRunsCard stats={stats} previous={previous} />
          <RecordsCard stats={stats} />
          <TotalsCard stats={stats} />
          <Text variant="caption" color="textMuted">
            La intensidad sale de la estructura de cada sesión, repartida en el tiempo que hiciste. El ritmo de carrera cuenta en la zona de
            la carrera que preparas.
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: space.lg },
  periodRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  periodLabel: { flex: 1 },
  cards: { gap: space.lg, marginTop: space.xs, marginBottom: sectionGap },
});
