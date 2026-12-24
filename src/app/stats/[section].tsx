/** Detail of a Progreso chart: week, form, recovery or habits. The large chart reads a point on tap or drag. */
import { Stack, useLocalSearchParams } from 'expo-router';

import { todayISO } from '@/domain/dates';
import { StatsForm } from '@/features/progress/StatsForm';
import { StatsHabits } from '@/features/progress/StatsHabits';
import { StatsRecovery } from '@/features/progress/StatsRecovery';
import { StatsWeek } from '@/features/progress/StatsWeek';
import { useHabitImpacts } from '@/features/progress/useHabitImpacts';
import { useProgressData } from '@/features/progress/useProgressData';
import { EmptyState, ErrorNotice, Screen, SkeletonBlocks } from '@/ui';

const TITLES = { week: 'Esta semana', form: 'Forma', recovery: 'Recuperación', habits: 'Hábitos' } as const;
type Section = keyof typeof TITLES;

function isSection(value: string | undefined): value is Section {
  return value != null && value in TITLES;
}

export default function StatsScreen() {
  const { section } = useLocalSearchParams<{ section?: string }>();
  const today = todayISO();
  const data = useProgressData(today);
  const habits = useHabitImpacts(today);
  const known = isSection(section);
  const title = known ? TITLES[section] : 'Progreso';

  return (
    <>
      <Stack.Screen options={{ title }} />
      <Screen inSheet onRefresh={data.refetch} refreshing={data.isRefetching}>
        {data.error ? <ErrorNotice message={data.error} onRetry={data.refetch} /> : null}
        {!known ? <EmptyState title="Esta sección no existe." /> : null}
        {known && data.isLoading ? <SkeletonBlocks label="Cargando tus datos" shape="chart" /> : null}
        {section === 'week' && data.volume.length > 0 ? <StatsWeek weeks={data.volume} /> : null}
        {section === 'form' && data.pmc?.hasData ? <StatsForm series={data.pmc} race={data.race} /> : null}
        {section === 'form' && data.pmc && !data.pmc.hasData ? <EmptyState title="Sin carga registrada todavía." /> : null}
        {section === 'recovery' && data.recovery ? <StatsRecovery series={data.recovery} /> : null}
        {section === 'habits' && habits.impacts ? <StatsHabits impacts={habits.impacts} noWatchData={habits.noWatchData} /> : null}
      </Screen>
    </>
  );
}
