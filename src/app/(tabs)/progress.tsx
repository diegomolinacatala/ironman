/**
 * Progreso: am I getting better? Three full-width charts (week, form, recovery) each with one
 * big number, the race on top, then Nutrición, Hábitos and Carreras as a list. Each chart opens
 * `/stats/[section]` with its detail. No folds.
 */
import { router, useLocalSearchParams } from 'expo-router';

import { useTabBottomPadding } from '@/features/accessory/useTabBottomPadding';
import { useInSight, useNewcomer } from '@/features/guide/stage';
import { nutritionFigure, weekFigure, weekPlannedText } from '@/features/progress/progressFigures';
import { ChartBlock } from '@/features/progress/ChartBlock';
import { ChartEmpty } from '@/features/progress/ChartEmpty';
import { FormChart } from '@/features/progress/FormChart';
import { formWord, pmcSummary } from '@/features/progress/pmcModel';
import { formatInt } from '@/features/progress/format';
import { RaceLine } from '@/features/progress/RaceLine';
import { RecoveryLines } from '@/features/progress/RecoveryLines';
import { TuneLine } from '@/features/progress/TuneLine';
import { useHabitImpacts } from '@/features/progress/useHabitImpacts';
import { useProgressData } from '@/features/progress/useProgressData';
import { trimLeadingEmpty, volumeSummary } from '@/features/progress/volumeModel';
import { WeekChart } from '@/features/progress/WeekChart';
import { StatsView } from '@/features/stats/StatsView';
import { useZoneReviewSnooze } from '@/features/progress/zoneReviewSnooze';
import { recoverySummary } from '@/features/progress/recoveryModel';
import { ThresholdSuggestions } from '@/features/thresholds/ThresholdSuggestions';
import { useToday } from '@/lib/useToday';
import { ErrorNotice, List, ListRow, Loading, Screen, Segmented } from '@/ui';

const open = (section: 'week' | 'form' | 'recovery' | 'habits') => () => router.push(`/stats/${section}`);

type ProgressView = 'trend' | 'stats';
const VIEW_OPTIONS: { value: ProgressView; label: string }[] = [
  { value: 'trend', label: 'Evolución' },
  { value: 'stats', label: 'Estadísticas' },
];

/** «Evolución | Estadísticas» under the title; the choice lives in the URL (`?view=`), like Plan. */
function ProgressViewSwitch({ value }: { value: ProgressView }) {
  return (
    <Segmented<ProgressView>
      accessibilityLabel="Vista de progreso"
      options={VIEW_OPTIONS}
      value={value}
      onChange={(view) => {
        if (view !== value) router.setParams({ view });
      }}
    />
  );
}

export default function ProgressScreen() {
  const params = useLocalSearchParams<{ view?: string }>();
  const view: ProgressView = params.view === 'stats' ? 'stats' : 'trend';
  const today = useToday();
  const inSight = useInSight();
  const newcomer = useNewcomer();
  const data = useProgressData(today);
  const bottomPadding = useTabBottomPadding();
  const zoneSnooze = useZoneReviewSnooze(today);
  const zoneTrend = zoneSnooze.loaded && !zoneSnooze.snoozed ? data.zoneTrend : null;
  const habits = useHabitImpacts(today);
  const week = weekFigure(data.volume);
  const latest = data.pmc?.hasData ? data.pmc.latest : null;
  const recovery = data.recovery ?? [];
  const hasRecovery = recovery.some((s) => s.latest != null);
  const habitsCount = habits.impacts?.filter((i) => i.direction === 'better' || i.direction === 'worse').length ?? 0;
  const zoneLine = zoneTrend ? (
    <TuneLine
      text={zoneTrend.message}
      detail={`${zoneTrend.detail} ${zoneTrend.advice}`}
      primary={{ label: 'Revisar', onPress: () => router.push('/settings/profile') }}
      dismiss={{ label: 'Ahora no', onPress: zoneSnooze.snooze }}
    />
  ) : null;

  return (
    <Screen
      title="Progreso"
      onRefresh={data.refetch}
      refreshing={data.isRefetching}
      contentStyle={bottomPadding != null ? { paddingBottom: bottomPadding } : undefined}>
      {view === 'stats' || inSight('fit') ? <ProgressViewSwitch value={view} /> : null}
      {view === 'stats' ? <StatsView today={today} /> : null}
      {view === 'stats' ? null : (
        <>
          {data.error ? <ErrorNotice message={data.error} onRetry={data.refetch} /> : null}
          {data.isLoading ? <Loading label="Cargando tu actividad…" /> : null}
          {data.racesLoaded ? <RaceLine race={data.race} today={today} predicted={data.predicted} /> : null}
          <ThresholdSuggestions today={today} fallback={zoneLine} />

          {data.volume.length > 0 ? (
            <ChartBlock
              title="Esta semana"
              value={week.value}
              unit={week.unit}
              caption={weekPlannedText(data.volume) ?? undefined}
              accessibilityLabel={`Esta semana. ${volumeSummary(data.volume)} Ver detalle.`}
              onPress={open('week')}>
              <WeekChart weeks={trimLeadingEmpty(data.volume)} />
            </ChartBlock>
          ) : null}

          {data.pmc && latest ? (
            <ChartBlock
              title="Forma"
              value={formatInt(latest.ctl)}
              caption={formWord(latest.tsb)}
              accessibilityLabel={`Forma. ${formWord(latest.tsb)}. ${pmcSummary(data.pmc)} Ver detalle.`}
              onPress={open('form')}>
              <FormChart series={data.pmc} race={data.race} />
            </ChartBlock>
          ) : data.pmc && !newcomer ? (
            <ChartEmpty title="Forma" message="Sin carga registrada todavía." />
          ) : null}

          {data.recovery && hasRecovery ? (
            <ChartBlock
              title="Recuperación"
              accessibilityLabel={`Recuperación. ${recovery.map(recoverySummary).join(' ')} Ver detalle.`}
              onPress={open('recovery')}>
              <RecoveryLines series={recovery} />
            </ChartBlock>
          ) : data.recovery && !newcomer ? (
            <ChartEmpty title="Recuperación" message="Conecta tu reloj para ver VFC, pulso y sueño." />
          ) : null}

          {inSight('more') ? (
            <List>
              <ListRow title="Nutrición" value={nutritionFigure(data.nutrition) ?? undefined} onPress={() => router.push('/nutrition')} />
              <ListRow title="Hábitos" value={habitsCount > 0 ? String(habitsCount) : undefined} onPress={open('habits')} />
              <ListRow
                title="Carreras"
                value={data.racesLoaded && data.upcomingRaces > 0 ? String(data.upcomingRaces) : undefined}
                onPress={() => router.push('/races')}
              />
            </List>
          ) : null}
        </>
      )}
    </Screen>
  );
}
